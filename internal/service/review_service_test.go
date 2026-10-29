package service

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// reviewFixture is a user with a trick and everything needed to practise
// it and have the practice graded.
type reviewFixture struct {
	reviews  *ReviewService
	plans    *PlanService
	criteria *CriterionService
	logs     *PracticeLogService
	sessions *PracticeSessionService
	stats    *StatsService
	tricks   *TrickService
	q        *dbgen.Queries
	owner    pgtype.UUID
	trick    pgtype.UUID
	ctx      context.Context
	t        *testing.T
}

func newReviewFixture(t *testing.T) reviewFixture {
	t.Helper()
	q, pool := newTestDB(t)
	ctx := context.Background()
	user := createTestUser(t, q)
	tricks := NewTrickService(q, pool)
	f := reviewFixture{
		reviews:  NewReviewService(pool, q, tricks),
		plans:    NewPlanService(pool, q, tricks),
		criteria: NewCriterionService(q, tricks),
		logs:     NewPracticeLogService(q),
		sessions: NewPracticeSessionService(pool, q),
		stats:    NewStatsService(q),
		tricks:   tricks,
		q:        q,
		owner:    user.ID,
		ctx:      ctx,
		t:        t,
	}
	f.trick = f.newTrick("review")
	return f
}

func (f reviewFixture) newTrick(prefix string) pgtype.UUID {
	f.t.Helper()
	trick, err := f.tricks.Create(f.ctx, f.owner, newTestUUID(f.t), named(prefix))
	if err != nil {
		f.t.Fatalf("create trick: %v", err)
	}
	return trick.ID
}

// bar sets the trick's baseline criterion: what counts as having
// practised it.
func (f reviewFixture) bar(trick pgtype.UUID, target float64) {
	f.t.Helper()
	if _, err := f.criteria.Set(f.ctx, f.owner, newTestUUID(f.t), trick, Bar{
		Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatBest,
		Comparator: dbgen.ComparatorGte, Target: target,
	}); err != nil {
		f.t.Fatalf("set criterion: %v", err)
	}
}

// session starts a session and returns it.
func (f reviewFixture) session() pgtype.UUID {
	f.t.Helper()
	session, err := f.sessions.Create(f.ctx, f.owner, newTestUUID(f.t), time.Now(), nil, nil)
	if err != nil {
		f.t.Fatalf("create session: %v", err)
	}
	return session.ID
}

// grade grades a session the way ending it does, without ending it.
func (f reviewFixture) grade(session pgtype.UUID) ([]dbgen.TrickReviewEvent, error) {
	f.t.Helper()
	row, err := f.sessions.Get(f.ctx, f.owner, session)
	if err != nil {
		f.t.Fatalf("get session: %v", err)
	}
	return gradeSession(f.ctx, f.q, f.owner, row)
}

// log records one run of a trick in a session.
func (f reviewFixture) log(session, trick pgtype.UUID, catches float64) {
	f.t.Helper()
	if _, err := f.logs.Create(f.ctx, f.owner, CreateLogParams{
		ID:          newTestUUID(f.t),
		SessionID:   session,
		TrickID:     trick,
		Metric:      dbgen.MetricCatches,
		Grain:       dbgen.GrainObservation,
		Attempts:    1,
		SumValue:    &catches,
		MaxValue:    &catches,
		MinValue:    &catches,
		PerformedAt: time.Now(),
	}); err != nil {
		f.t.Fatalf("log: %v", err)
	}
}

// due makes a trick fall due in the past, the way one does when its
// interval runs out while nobody is practising it.
func (f reviewFixture) due(trick pgtype.UUID, daysAgo int) {
	f.t.Helper()
	ease, err := numericFromFloat64(defaultEase)
	if err != nil {
		f.t.Fatalf("ease: %v", err)
	}
	now := requiredTimestamptz(time.Now())
	if _, err := f.q.ScheduleTrickReview(f.ctx, dbgen.ScheduleTrickReviewParams{
		UserID:         f.owner,
		TrickID:        trick,
		DueAt:          requiredTimestamptz(time.Now().AddDate(0, 0, -daysAgo)),
		IntervalDays:   pgtype.Int4{Int32: 3, Valid: true},
		Ease:           ease,
		LastReviewedAt: now,
		CreatedAt:      now,
	}); err != nil {
		f.t.Fatalf("schedule: %v", err)
	}
}

func (f reviewFixture) review(trick pgtype.UUID) Review {
	f.t.Helper()
	review, err := f.reviews.Get(f.ctx, f.owner, trick, 20)
	if err != nil {
		f.t.Fatalf("Get review: %v", err)
	}
	return review
}

func TestReviewService_NoScheduleUntilSomethingGradesIt(t *testing.T) {
	f := newReviewFixture(t)
	review := f.review(f.trick)
	if review.Schedule != nil {
		t.Error("an untouched trick should have no schedule")
	}
	if len(review.Events) != 0 || review.TotalEvents != 0 {
		t.Errorf("history = %d of %d, want nothing", len(review.Events), review.TotalEvents)
	}
}

func TestReviewService_ManualGradeStartsAndGrowsTheSchedule(t *testing.T) {
	f := newReviewFixture(t)

	first, err := f.reviews.Grade(f.ctx, f.owner, f.trick, newTestUUID(t), dbgen.ReviewGradeGood)
	if err != nil {
		t.Fatalf("Grade: %v", err)
	}
	if first.Schedule == nil {
		t.Fatal("grading should create a schedule")
	}
	if got := first.Schedule.IntervalDays.Int32; got != 2 {
		t.Errorf("first interval = %d days, want 2", got)
	}
	if len(first.Events) != 1 || first.Events[0].Source != dbgen.ReviewSourceManual {
		t.Errorf("history = %+v, want one manual grading", first.Events)
	}
	// The event carries the schedule it produced, so the history stays
	// readable after the algorithm is tuned.
	if first.Events[0].IntervalDaysAfter != first.Schedule.IntervalDays.Int32 {
		t.Errorf("event interval %d does not match the schedule's %d",
			first.Events[0].IntervalDaysAfter, first.Schedule.IntervalDays.Int32)
	}

	second, err := f.reviews.Grade(f.ctx, f.owner, f.trick, newTestUUID(t), dbgen.ReviewGradeGood)
	if err != nil {
		t.Fatalf("Grade again: %v", err)
	}
	if second.Schedule.IntervalDays.Int32 <= first.Schedule.IntervalDays.Int32 {
		t.Errorf("a second pass should stretch the interval, got %d after %d",
			second.Schedule.IntervalDays.Int32, first.Schedule.IntervalDays.Int32)
	}
	if second.TotalEvents != 2 {
		t.Errorf("gradings = %d, want 2", second.TotalEvents)
	}
}

func TestReviewService_AMissCountsALapse(t *testing.T) {
	f := newReviewFixture(t)
	if _, err := f.reviews.Grade(f.ctx, f.owner, f.trick, newTestUUID(t), dbgen.ReviewGradeGood); err != nil {
		t.Fatalf("Grade: %v", err)
	}
	missed, err := f.reviews.Grade(f.ctx, f.owner, f.trick, newTestUUID(t), dbgen.ReviewGradeFail)
	if err != nil {
		t.Fatalf("Grade fail: %v", err)
	}
	if missed.Schedule.IntervalDays.Int32 != 1 {
		t.Errorf("a miss should send the trick back to tomorrow, got %d days", missed.Schedule.IntervalDays.Int32)
	}
	if missed.Schedule.Lapses != 1 {
		t.Errorf("lapses = %d, want 1", missed.Schedule.Lapses)
	}
}

func TestReviewService_GradesASessionAgainstTheTricksOwnBar(t *testing.T) {
	f := newReviewFixture(t)
	f.bar(f.trick, 50)
	session := f.session()
	f.log(session, f.trick, 60)

	events, err := f.grade(session)
	if err != nil {
		t.Fatalf("grade: %v", err)
	}
	if len(events) != 1 {
		t.Fatalf("got %d gradings, want 1", len(events))
	}
	event := events[0]
	if event.Source != dbgen.ReviewSourceDerived {
		t.Errorf("source = %s, want derived", event.Source)
	}
	if event.Grade != dbgen.ReviewGradeGood {
		t.Errorf("60 against a bar of 50 graded %s, want good", event.Grade)
	}
	// What the grade was read from, so the history can say "60 >= 50".
	if got := floatOrZero(event.Achieved); got != 60 {
		t.Errorf("achieved = %v, want 60", got)
	}
	if got := floatOrZero(event.Target); got != 50 {
		t.Errorf("target = %v, want 50", got)
	}
	if !event.SessionID.Valid || event.SessionID != session {
		t.Error("a derived grade should name the session it came from")
	}
	if f.review(f.trick).Schedule == nil {
		t.Error("grading a session should leave the trick with a schedule")
	}
}

func TestReviewService_GradingASessionTwiceChangesNothing(t *testing.T) {
	f := newReviewFixture(t)
	f.bar(f.trick, 50)
	session := f.session()
	f.log(session, f.trick, 60)

	if _, err := f.grade(session); err != nil {
		t.Fatalf("grade: %v", err)
	}
	before := f.review(f.trick)
	again, err := f.grade(session)
	if err != nil {
		t.Fatalf("grade again: %v", err)
	}
	if len(again) != 0 {
		t.Errorf("a second grading produced %d events, want none", len(again))
	}
	after := f.review(f.trick)
	if after.TotalEvents != before.TotalEvents {
		t.Errorf("gradings = %d, want the %d from the first pass", after.TotalEvents, before.TotalEvents)
	}
	if after.Schedule.DueAt != before.Schedule.DueAt {
		t.Error("ending a session twice must not push the interval twice")
	}
}

func TestPracticeSessionService_EndGradesTheSession(t *testing.T) {
	f := newReviewFixture(t)
	f.bar(f.trick, 50)
	session := f.session()
	f.log(session, f.trick, 60)

	if _, err := f.sessions.End(f.ctx, f.owner, session, time.Now()); err != nil {
		t.Fatalf("End: %v", err)
	}
	review := f.review(f.trick)
	if review.TotalEvents != 1 || review.Events[0].SessionID != session {
		t.Errorf("history = %+v, want one grading from the session", review.Events)
	}
	// Ending again, after a log is corrected say, does not grade twice.
	if _, err := f.sessions.End(f.ctx, f.owner, session, time.Now()); err != nil {
		t.Fatalf("End again: %v", err)
	}
	if got := f.review(f.trick).TotalEvents; got != 1 {
		t.Errorf("gradings after ending twice = %d, want 1", got)
	}
}

func TestPracticeSessionService_EndIsUndoneWhenGradingFails(t *testing.T) {
	f := newReviewFixture(t)
	f.bar(f.trick, 50)
	session := f.session()
	f.log(session, f.trick, 60)

	failing := NewPracticeSessionService(failingGrades{f.sessions.db}, f.q)
	if _, err := failing.End(f.ctx, f.owner, session, time.Now()); err == nil {
		t.Fatal("End succeeded although grading failed")
	}
	row, err := f.sessions.Get(f.ctx, f.owner, session)
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if row.EndedAt.Valid {
		t.Error("the session ended although grading it failed")
	}
}

// failingGrades begins transactions in which recording a grade fails.
type failingGrades struct{ db TxBeginner }

func (b failingGrades) Begin(ctx context.Context) (pgx.Tx, error) {
	tx, err := b.db.Begin(ctx)
	if err != nil {
		return nil, err
	}
	return failingGradesTx{tx}, nil
}

type failingGradesTx struct{ pgx.Tx }

func (tx failingGradesTx) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	if strings.Contains(sql, "INSERT INTO trick_review_event") {
		return failingRow{}
	}
	return tx.Tx.QueryRow(ctx, sql, args...)
}

type failingRow struct{}

func (failingRow) Scan(...any) error { return errors.New("grading failed") }

func TestReviewService_SessionWithoutABarIsNotGraded(t *testing.T) {
	f := newReviewFixture(t)
	session := f.session()
	f.log(session, f.trick, 60)

	events, err := f.grade(session)
	if err != nil {
		t.Fatalf("grade: %v", err)
	}
	if len(events) != 0 {
		t.Errorf("got %d gradings, want none: nothing says what counts as practising this trick", len(events))
	}
	if f.review(f.trick).Schedule != nil {
		t.Error("a trick with no criterion should still have no schedule")
	}
}

func TestReviewService_OptingOutKeepsPracticeFromRegrading(t *testing.T) {
	f := newReviewFixture(t)
	f.bar(f.trick, 50)
	if _, err := f.reviews.SetOptedOut(f.ctx, f.owner, f.trick, true); err != nil {
		t.Fatalf("SetOptedOut: %v", err)
	}
	session := f.session()
	f.log(session, f.trick, 60)

	events, err := f.grade(session)
	if err != nil {
		t.Fatalf("grade: %v", err)
	}
	if len(events) != 0 {
		t.Errorf("an opted-out trick was graded %d times, want none", len(events))
	}

	// Opting back in leaves the trick gradable again.
	if _, err := f.reviews.SetOptedOut(f.ctx, f.owner, f.trick, false); err != nil {
		t.Fatalf("SetOptedOut back in: %v", err)
	}
	events, err = f.grade(session)
	if err != nil {
		t.Fatalf("grade after opting in: %v", err)
	}
	if len(events) != 1 {
		t.Errorf("got %d gradings after opting back in, want 1", len(events))
	}
}

func TestReviewService_DueIsTheGradedTricksOnly(t *testing.T) {
	f := newReviewFixture(t)
	snoozed := f.newTrick("snoozed")
	if _, err := f.stats.Snooze(f.ctx, f.owner, snoozed); err != nil {
		t.Fatalf("Snooze: %v", err)
	}
	f.due(f.trick, 1)

	rows, err := f.reviews.Due(f.ctx, f.owner, time.Now(), 10)
	if err != nil {
		t.Fatalf("Due: %v", err)
	}
	var sawDue, sawSnoozed bool
	for _, r := range rows {
		sawDue = sawDue || r.Trick.ID == f.trick
		sawSnoozed = sawSnoozed || r.Trick.ID == snoozed
	}
	if !sawDue {
		t.Error("a trick whose interval ran out should be due")
	}
	if sawSnoozed {
		t.Error("a snooze is a due date without a schedule, so it belongs to the staleness tier, not the review queue")
	}

	if _, err := f.reviews.SetOptedOut(f.ctx, f.owner, f.trick, true); err != nil {
		t.Fatalf("SetOptedOut: %v", err)
	}
	rows, err = f.reviews.Due(f.ctx, f.owner, time.Now(), 10)
	if err != nil {
		t.Fatalf("Due after opting out: %v", err)
	}
	for _, r := range rows {
		if r.Trick.ID == f.trick {
			t.Error("an opted-out trick should never be due")
		}
	}
}

func TestReviewService_SnoozedTrickGradesAsAFirstGrade(t *testing.T) {
	f := newReviewFixture(t)
	if _, err := f.stats.Snooze(f.ctx, f.owner, f.trick); err != nil {
		t.Fatalf("Snooze: %v", err)
	}
	review, err := f.reviews.Grade(f.ctx, f.owner, f.trick, newTestUUID(t), dbgen.ReviewGradeGood)
	if err != nil {
		t.Fatalf("Grade: %v", err)
	}
	// A snooze sets a due date and nothing else, so the first real
	// grade must start from the first-interval table rather than grow
	// an interval that was never there.
	if got := review.Schedule.IntervalDays.Int32; got != 2 {
		t.Errorf("interval = %d days, want the first-grade 2", got)
	}
}

func TestReviewService_FillsReviewSlotsFromTheQueue(t *testing.T) {
	f := newReviewFixture(t)
	queued := f.newTrick("queued")
	// The trick already in the plan is the more overdue of the two, so
	// filling the slot has to pass over it rather than take the top of
	// the queue.
	f.due(f.trick, 5)
	f.due(queued, 1)

	plan, err := f.plans.UpNext(f.ctx, f.owner)
	if err != nil {
		t.Fatalf("UpNext: %v", err)
	}
	if _, err := f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &f.trick,
	}); err != nil {
		t.Fatalf("AddEntry: %v", err)
	}
	if _, err := f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindReviewSlot,
	}); err != nil {
		t.Fatalf("AddEntry review slot: %v", err)
	}

	filled, err := f.reviews.FillReviewSlots(f.ctx, f.owner, plan.ID)
	if err != nil {
		t.Fatalf("FillReviewSlots: %v", err)
	}
	if len(filled) != 1 {
		t.Fatalf("filled %d slots, want 1", len(filled))
	}
	if filled[0].TrickID != queued {
		t.Error("a trick the plan already names should not be offered to it again")
	}

	// Filling again has nothing to fill: the slot is taken.
	again, err := f.reviews.FillReviewSlots(f.ctx, f.owner, plan.ID)
	if err != nil {
		t.Fatalf("FillReviewSlots again: %v", err)
	}
	if len(again) != 0 {
		t.Errorf("filled %d slots on a second pass, want none", len(again))
	}
}

func TestReviewService_FillsReviewSlotsFromUpNext(t *testing.T) {
	f := newReviewFixture(t)
	queued := f.newTrick("saved-for-later")

	// Nothing is due: f.trick has no schedule at all, and the queue is
	// the only place a trick is waiting.
	upNext, err := f.plans.UpNext(f.ctx, f.owner)
	if err != nil {
		t.Fatalf("UpNext: %v", err)
	}
	queuedEntry, err := f.plans.AddEntry(f.ctx, f.owner, upNext.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &queued,
	})
	if err != nil {
		t.Fatalf("AddEntry to the queue: %v", err)
	}

	day := time.Now().Add(24 * time.Hour)
	plan, err := f.plans.Create(f.ctx, f.owner, newTestUUID(t), &day, nil, nil)
	if err != nil {
		t.Fatalf("Create plan: %v", err)
	}
	if _, err := f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindReviewSlot,
	}); err != nil {
		t.Fatalf("AddEntry review slot: %v", err)
	}

	filled, err := f.reviews.FillReviewSlots(f.ctx, f.owner, plan.ID)
	if err != nil {
		t.Fatalf("FillReviewSlots: %v", err)
	}
	if len(filled) != 1 {
		t.Fatalf("filled %d slots, want the one from the queue", len(filled))
	}
	if filled[0].TrickID != queued {
		t.Errorf("filled with %v, want the queued trick %v", filled[0].TrickID, queued)
	}

	// The trick left the queue with it, so it is not queued twice over.
	left, err := f.plans.Entries(f.ctx, f.owner, upNext.ID)
	if err != nil {
		t.Fatalf("Entries of the queue: %v", err)
	}
	for _, e := range left {
		if e.Item.ID == queuedEntry.ID {
			t.Error("the trick is still in the queue after being pulled into a plan")
		}
	}

	// And a second pass has nothing left to take.
	again, err := f.reviews.FillReviewSlots(f.ctx, f.owner, plan.ID)
	if err != nil {
		t.Fatalf("FillReviewSlots again: %v", err)
	}
	if len(again) != 0 {
		t.Errorf("filled %d slots on a second pass, want none", len(again))
	}
}
