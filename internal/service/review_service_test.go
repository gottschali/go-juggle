package service

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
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
		logs:     NewPracticeLogService(q, pool),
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
	trick := must.OK(f.tricks.Create(f.ctx, f.owner, newTestUUID(f.t), named(prefix)))(f.t, "create trick")
	return trick.ID
}

// bar sets the trick's baseline criterion: what counts as having
// practised it.
func (f reviewFixture) bar(trick pgtype.UUID, target float64) {
	f.t.Helper()
	must.OK(f.criteria.Set(f.ctx, f.owner, newTestUUID(f.t), trick, Bar{
		Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatBest,
		Comparator: dbgen.ComparatorGte, Target: target,
	}))(f.t, "set criterion")
}

// session starts a session and returns it.
func (f reviewFixture) session() pgtype.UUID {
	f.t.Helper()
	session := must.OK(f.sessions.Create(f.ctx, f.owner, newTestUUID(f.t), time.Now(), nil, nil))(f.t, "create session")
	return session.ID
}

// grade grades a session the way ending it does, without ending it.
func (f reviewFixture) grade(session pgtype.UUID) ([]dbgen.TrickReviewEvent, error) {
	f.t.Helper()
	row := must.OK(f.sessions.Get(f.ctx, f.owner, session))(f.t, "get session")
	return gradeSession(f.ctx, f.q, f.owner, row)
}

// log records one run of a trick in a session.
func (f reviewFixture) log(session, trick pgtype.UUID, catches float64) {
	f.t.Helper()
	must.OK(f.logs.Create(f.ctx, f.owner, CreateLogParams{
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
	}))(f.t, "log")
}

// due makes a trick fall due in the past, the way one does when its
// interval runs out while nobody is practising it.
func (f reviewFixture) due(trick pgtype.UUID, daysAgo int) {
	f.t.Helper()
	ease, err := numericFromFloat64(defaultEase)
	require.NoError(f.t, err, "ease")
	now := requiredTimestamptz(time.Now())
	must.OK(f.q.ScheduleTrickReview(f.ctx, dbgen.ScheduleTrickReviewParams{
		UserID:         f.owner,
		TrickID:        trick,
		DueAt:          requiredTimestamptz(time.Now().AddDate(0, 0, -daysAgo)),
		IntervalDays:   pgtype.Int4{Int32: 3, Valid: true},
		Ease:           ease,
		LastReviewedAt: now,
		CreatedAt:      now,
	}))(f.t, "schedule")
}

func (f reviewFixture) review(trick pgtype.UUID) Review {
	f.t.Helper()
	review := must.OK(f.reviews.Get(f.ctx, f.owner, trick, 20))(f.t, "Get review")
	return review
}

func TestReviewService_NoScheduleUntilSomethingGradesIt(t *testing.T) {
	f := newReviewFixture(t)
	review := f.review(f.trick)
	assert.Nil(t, review.Schedule, "an untouched trick should have no schedule")
	assert.Empty(t, review.Events, "history = %d of %d, want nothing", len(review.Events), review.TotalEvents)
	assert.EqualValues(t, 0, review.TotalEvents, "history = %d of %d, want nothing", len(review.Events), review.TotalEvents)
}

func TestReviewService_ManualGradeStartsAndGrowsTheSchedule(t *testing.T) {
	f := newReviewFixture(t)

	first, err := f.reviews.Grade(f.ctx, f.owner, f.trick, newTestUUID(t), dbgen.ReviewGradeGood)
	require.NoError(t, err, "Grade")
	require.NotNil(t, first.Schedule, "grading should create a schedule")
	got := first.Schedule.IntervalDays.Int32
	assert.EqualValues(t, 2, got)
	assert.Len(t, first.Events, 1)
	assert.Equal(t, dbgen.ReviewSourceManual, first.Events[0].Source)
	// The event carries the schedule it produced, so the history stays
	// readable after the algorithm is tuned.
	assert.Equal(t, first.Schedule.IntervalDays.Int32, first.Events[0].IntervalDaysAfter)

	second := must.OK(f.reviews.Grade(f.ctx, f.owner, f.trick, newTestUUID(t), dbgen.ReviewGradeGood))(t, "Grade again")
	assert.Greater(t, second.Schedule.IntervalDays.Int32, first.Schedule.IntervalDays.Int32)
	assert.EqualValues(t, 2, second.TotalEvents)
}

func TestReviewService_AMissCountsALapse(t *testing.T) {
	f := newReviewFixture(t)
	_, err := f.reviews.Grade(f.ctx, f.owner, f.trick, newTestUUID(t), dbgen.ReviewGradeGood)
	require.NoError(t, err, "Grade")
	missed := must.OK(f.reviews.Grade(f.ctx, f.owner, f.trick, newTestUUID(t), dbgen.ReviewGradeFail))(t, "Grade fail")
	assert.EqualValues(t, 1, missed.Schedule.IntervalDays.Int32)
	assert.EqualValues(t, 1, missed.Schedule.Lapses)
}

func TestReviewService_GradesASessionAgainstTheTricksOwnBar(t *testing.T) {
	f := newReviewFixture(t)
	f.bar(f.trick, 50)
	session := f.session()
	f.log(session, f.trick, 60)

	events := must.OK(f.grade(session))(t, "grade")
	require.Len(t, events, 1)
	event := events[0]
	assert.Equal(t, dbgen.ReviewSourceDerived, event.Source)
	assert.Equal(t, dbgen.ReviewGradeGood, event.Grade)
	// What the grade was read from, so the history can say "60 >= 50".
	got := floatOrZero(event.Achieved)
	assert.InDelta(t, 60, got, 1e-9)
	got = floatOrZero(event.Target)
	assert.InDelta(t, 50, got, 1e-9)
	assert.True(t, event.SessionID.Valid, "a derived grade should name the session it came from")
	assert.Equal(t, session, event.SessionID, "a derived grade should name the session it came from")
	assert.NotNil(t, f.review(f.trick).Schedule, "grading a session should leave the trick with a schedule")
}

func TestReviewService_GradingASessionTwiceChangesNothing(t *testing.T) {
	f := newReviewFixture(t)
	f.bar(f.trick, 50)
	session := f.session()
	f.log(session, f.trick, 60)

	_, err := f.grade(session)
	require.NoError(t, err, "grade")
	before := f.review(f.trick)
	again := must.OK(f.grade(session))(t, "grade again")
	assert.Empty(t, again)
	after := f.review(f.trick)
	assert.Equal(t, before.TotalEvents, after.TotalEvents)
	assert.Equal(t, before.Schedule.DueAt, after.Schedule.DueAt, "ending a session twice must not push the interval twice")
}

func TestPracticeSessionService_EndGradesTheSession(t *testing.T) {
	f := newReviewFixture(t)
	f.bar(f.trick, 50)
	session := f.session()
	f.log(session, f.trick, 60)

	_, err := f.sessions.End(f.ctx, f.owner, session, time.Now())
	require.NoError(t, err, "End")
	review := f.review(f.trick)
	assert.EqualValues(t, 1, review.TotalEvents, "history = %+v, want one grading from the session", review.Events)
	assert.Equal(t, session, review.Events[0].SessionID)
	// Ending again, after a log is corrected say, does not grade twice.
	must.OK(f.sessions.End(f.ctx, f.owner, session, time.Now()))(t, "End again")
	got := f.review(f.trick).TotalEvents
	assert.EqualValues(t, 1, got)
}

func TestPracticeSessionService_EndIsUndoneWhenGradingFails(t *testing.T) {
	f := newReviewFixture(t)
	f.bar(f.trick, 50)
	session := f.session()
	f.log(session, f.trick, 60)

	failing := NewPracticeSessionService(failingGrades{f.sessions.db}, f.q)
	_, err := failing.End(f.ctx, f.owner, session, time.Now())
	require.Error(t, err, "End succeeded although grading failed")
	row := must.OK(f.sessions.Get(f.ctx, f.owner, session))(t, "Get")
	assert.False(t, row.EndedAt.Valid, "the session ended although grading it failed")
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

	events := must.OK(f.grade(session))(t, "grade")
	assert.Empty(t, events)
	assert.Nil(t, f.review(f.trick).Schedule, "a trick with no criterion should still have no schedule")
}

func TestReviewService_OptingOutKeepsPracticeFromRegrading(t *testing.T) {
	f := newReviewFixture(t)
	f.bar(f.trick, 50)
	_, err := f.reviews.SetOptedOut(f.ctx, f.owner, f.trick, true)
	require.NoError(t, err, "SetOptedOut")
	session := f.session()
	f.log(session, f.trick, 60)

	events, err := f.grade(session)
	require.NoError(t, err, "grade")
	assert.Empty(t, events)

	// Opting back in leaves the trick gradable again.
	must.OK(f.reviews.SetOptedOut(f.ctx, f.owner, f.trick, false))(t, "SetOptedOut back in")
	events = must.OK(f.grade(session))(t, "grade after opting in")
	assert.Len(t, events, 1)
}

func TestReviewService_DueIsTheGradedTricksOnly(t *testing.T) {
	f := newReviewFixture(t)
	snoozed := f.newTrick("snoozed")
	_, err := f.stats.Snooze(f.ctx, f.owner, snoozed)
	require.NoError(t, err, "Snooze")
	f.due(f.trick, 1)

	rows, err := f.reviews.Due(f.ctx, f.owner, time.Now(), 10)
	require.NoError(t, err, "Due")
	var sawDue, sawSnoozed bool
	for _, r := range rows {
		sawDue = sawDue || r.Trick.ID == f.trick
		sawSnoozed = sawSnoozed || r.Trick.ID == snoozed
	}
	assert.True(t, sawDue, "a trick whose interval ran out should be due")
	assert.False(t, sawSnoozed, "a snooze is a due date without a schedule, so it belongs to the staleness tier, not the review queue")
	// The badge's count is the same queue, without a limit.
	assert.EqualValues(t, len(rows), must.OK(f.reviews.DueCount(f.ctx, f.owner, time.Now()))(t), "DueCount")

	must.OK(f.reviews.SetOptedOut(f.ctx, f.owner, f.trick, true))(t, "SetOptedOut")
	rows = must.OK(f.reviews.Due(f.ctx, f.owner, time.Now(), 10))(t, "Due after opting out")
	for _, r := range rows {
		assert.NotEqual(t, f.trick, r.Trick.ID, "an opted-out trick should never be due")
	}
	assert.EqualValues(t, len(rows), must.OK(f.reviews.DueCount(f.ctx, f.owner, time.Now()))(t), "DueCount after opting out")
}

func TestReviewService_SnoozedTrickGradesAsAFirstGrade(t *testing.T) {
	f := newReviewFixture(t)
	_, err := f.stats.Snooze(f.ctx, f.owner, f.trick)
	require.NoError(t, err, "Snooze")
	review := must.OK(f.reviews.Grade(f.ctx, f.owner, f.trick, newTestUUID(t), dbgen.ReviewGradeGood))(t, "Grade")
	// A snooze sets a due date and nothing else, so the first real
	// grade must start from the first-interval table rather than grow
	// an interval that was never there.
	got := review.Schedule.IntervalDays.Int32
	assert.EqualValues(t, 2, got)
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
	require.NoError(t, err, "UpNext")
	must.OK(f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &f.trick,
	}))(t, "AddEntry")
	must.OK(f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindReviewSlot,
	}))(t, "AddEntry review slot")

	filled, err := f.reviews.FillReviewSlots(f.ctx, f.owner, plan.ID)
	require.NoError(t, err, "FillReviewSlots")
	require.Len(t, filled, 1)
	assert.Equal(t, queued, filled[0].TrickID, "a trick the plan already names should not be offered to it again")

	// Filling again has nothing to fill: the slot is taken.
	again := must.OK(f.reviews.FillReviewSlots(f.ctx, f.owner, plan.ID))(t, "FillReviewSlots again")
	assert.Empty(t, again)
}

func TestReviewService_FillsReviewSlotsFromUpNext(t *testing.T) {
	f := newReviewFixture(t)
	queued := f.newTrick("saved-for-later")

	// Nothing is due: f.trick has no schedule at all, and the queue is
	// the only place a trick is waiting.
	upNext, err := f.plans.UpNext(f.ctx, f.owner)
	require.NoError(t, err, "UpNext")
	queuedEntry, err := f.plans.AddEntry(f.ctx, f.owner, upNext.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &queued,
	})
	require.NoError(t, err, "AddEntry to the queue")

	day := time.Now().Add(24 * time.Hour)
	plan, err := f.plans.Create(f.ctx, f.owner, newTestUUID(t), &day, nil, nil)
	require.NoError(t, err, "Create plan")
	must.OK(f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindReviewSlot,
	}))(t, "AddEntry review slot")

	filled, err := f.reviews.FillReviewSlots(f.ctx, f.owner, plan.ID)
	require.NoError(t, err, "FillReviewSlots")
	require.Len(t, filled, 1)
	assert.Equal(t, queued, filled[0].TrickID)

	// The trick left the queue with it, so it is not queued twice over.
	left, err := f.plans.Entries(f.ctx, f.owner, upNext.ID)
	require.NoError(t, err, "Entries of the queue")
	for _, e := range left {
		assert.NotEqual(t, queuedEntry.ID, e.Item.ID, "the trick is still in the queue after being pulled into a plan")
	}

	// And a second pass has nothing left to take.
	again := must.OK(f.reviews.FillReviewSlots(f.ctx, f.owner, plan.ID))(t, "FillReviewSlots again")
	assert.Empty(t, again)
}

func TestPracticeLogService_LateLogIsGraded(t *testing.T) {
	f := newReviewFixture(t)
	f.bar(f.trick, 50)
	session := f.session()
	other := f.newTrick("late")
	f.bar(other, 50)
	f.log(session, f.trick, 60)
	must.OK(f.sessions.End(f.ctx, f.owner, session, time.Now()))(t, "End")
	assert.EqualValues(t, 0, f.review(other).TotalEvents)

	f.log(session, other, 60)
	assert.EqualValues(t, 1, f.review(other).TotalEvents, "a log after the end grades its trick")
	assert.EqualValues(t, 1, f.review(f.trick).TotalEvents, "the first trick is not graded twice")
}
