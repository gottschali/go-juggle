package service

import (
	"context"
	"errors"
	"fmt"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// ErrInvalidGrade is returned for a grade outside the four review_grade
// values.
var ErrInvalidGrade = errors.New("invalid review grade")

// ReviewService is the storage half of spaced repetition (#84): it reads
// and writes trick_review and the trick_review_event history, and leaves
// the arithmetic to NextSchedule and GradeFor. A grade is recorded either by hand or derived from a
// session's logs against the trick's baseline criterion.
type ReviewService struct {
	db     TxBeginner
	q      *dbgen.Queries
	tricks *TrickService
}

// NewReviewService constructs a ReviewService.
func NewReviewService(db TxBeginner, q *dbgen.Queries, tricks *TrickService) *ReviewService {
	return &ReviewService{db: db, q: q, tricks: tricks}
}

// Review is what the trick page's review section shows: the schedule, if
// the trick has one, and the gradings that produced it.
type Review struct {
	// Schedule is the stored row. Nil for a trick that has never been
	// graded or snoozed, which is the normal state for most tricks.
	Schedule *dbgen.TrickReview
	// Events is the most recent history, newest first.
	Events []dbgen.TrickReviewEvent
	// TotalEvents is how many gradings there are in all, so the page can
	// say that the list is only the latest few.
	TotalEvents int64
}

// Get reads a trick's schedule and the last historyLimit gradings.
func (s *ReviewService) Get(ctx context.Context, owner, trickID pgtype.UUID, historyLimit int32) (Review, error) {
	if _, err := s.tricks.GetReadable(ctx, owner, trickID); err != nil {
		return Review{}, err
	}
	review := Review{}
	row, err := s.q.GetTrickReview(ctx, dbgen.GetTrickReviewParams{UserID: owner, TrickID: trickID})
	switch {
	case err == nil:
		review.Schedule = &row
	case errors.Is(err, pgx.ErrNoRows): // no schedule, which is not an error state
	default:
		return Review{}, fmt.Errorf("review: get: %w", err)
	}
	events, err := s.q.ListTrickReviewEvents(ctx, dbgen.ListTrickReviewEventsParams{
		UserID: owner, TrickID: trickID, Limit: historyLimit,
	})
	if err != nil {
		return Review{}, fmt.Errorf("review: history: %w", err)
	}
	review.Events = events
	total, err := s.q.CountTrickReviewEvents(ctx, dbgen.CountTrickReviewEventsParams{UserID: owner, TrickID: trickID})
	if err != nil {
		return Review{}, fmt.Errorf("review: history count: %w", err)
	}
	review.TotalEvents = total
	return review, nil
}

// Due is the tricks whose review has come around, soonest first. Tricks
// that have never been graded have no schedule to be due on and belong
// to StatsService.LeastRecentlyPracticed, the staleness tier of the same
// list.
func (s *ReviewService) Due(ctx context.Context, owner pgtype.UUID, at time.Time, limit int32) ([]dbgen.DueTricksForReviewRow, error) {
	rows, err := s.q.DueTricksForReview(ctx, dbgen.DueTricksForReviewParams{
		UserID: owner, At: requiredTimestamptz(at), RowLimit: limit,
	})
	if err != nil {
		return nil, fmt.Errorf("review: due: %w", err)
	}
	return rows, nil
}

// DueCount is how many tricks Due would list without a limit.
func (s *ReviewService) DueCount(ctx context.Context, owner pgtype.UUID, at time.Time) (int64, error) {
	n, err := s.q.CountDueTricksForReview(ctx, dbgen.CountDueTricksForReviewParams{
		UserID: owner, At: requiredTimestamptz(at),
	})
	if err != nil {
		return 0, fmt.Errorf("review: due count: %w", err)
	}
	return n, nil
}

// DueConstrained is Due kept to a session's training constraints (#147):
// the first limit due tricks that fit, rather than the first limit due.
func (s *ReviewService) DueConstrained(
	ctx context.Context, owner pgtype.UUID, at time.Time, limit int32, c *TrickConstraints,
) ([]dbgen.DueTricksForReviewRow, error) {
	if c == nil || !c.Narrows() {
		return s.Due(ctx, owner, at, limit)
	}
	rows, err := s.Due(ctx, owner, at, constrainedFetchLimit)
	if err != nil {
		return nil, err
	}
	return keepConstrainedRows(ctx, s.tricks, owner, c, rows,
		func(r dbgen.DueTricksForReviewRow) pgtype.UUID { return r.Trick.ID }, int(limit))
}

// Grade records a grade the user gave by hand and moves the schedule on.
// Manual grading is what makes review usable for a trick with no
// criterion, and the user's override when they disagree with a derived
// grade.
func (s *ReviewService) Grade(ctx context.Context, owner, trickID, eventID pgtype.UUID, grade dbgen.ReviewGrade) (Review, error) {
	if err := validateGrade(grade); err != nil {
		return Review{}, err
	}
	if _, err := s.tricks.GetReadable(ctx, owner, trickID); err != nil {
		return Review{}, err
	}
	current, err := s.currentSchedule(ctx, s.q, owner, trickID)
	if err != nil {
		return Review{}, err
	}
	err = inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		_, err := applyGrade(ctx, q, grading{
			EventID: eventID,
			Owner:   owner,
			TrickID: trickID,
			Grade:   grade,
			Source:  dbgen.ReviewSourceManual,
			Current: current,
		}, time.Now())
		return err
	})
	if err != nil {
		return Review{}, err
	}
	return s.Get(ctx, owner, trickID, defaultReviewHistory)
}

// defaultReviewHistory is how much of the grade history a write returns,
// so the trick page can re-render from the response.
const defaultReviewHistory = 20

// gradeSession derives a grade for every trick owner's session logged
// that has a baseline criterion, and moves those tricks' schedules on.
// PracticeSessionService.End calls it in the transaction that ends the
// session. A trick already graded from this session is skipped, so a
// session that was ended, had its logs corrected, and was ended again
// grades only the tricks it had not graded before.
//
// Only the trick's own criterion is read, never a plan entry's override:
// an easy warmup bar must not inflate a review interval.
func gradeSession(ctx context.Context, q *dbgen.Queries, owner pgtype.UUID, session dbgen.PracticeSession) ([]dbgen.TrickReviewEvent, error) {
	if session.Status == dbgen.SessionStatusPlanned {
		// Nothing has been thrown yet, so there is nothing to grade.
		return nil, nil
	}
	sessionID := session.ID
	stats, err := q.SessionTrickStats(ctx, sessionID)
	if err != nil {
		return nil, fmt.Errorf("review: session stats: %w", err)
	}
	trickIDs := make([]pgtype.UUID, 0, len(stats))
	seen := map[pgtype.UUID]bool{}
	for _, st := range stats {
		if !seen[st.TrickID] {
			seen[st.TrickID] = true
			trickIDs = append(trickIDs, st.TrickID)
		}
	}
	if len(trickIDs) == 0 {
		return nil, nil
	}
	criteria, err := q.ListPracticeCriteriaForTricks(ctx, dbgen.ListPracticeCriteriaForTricksParams{
		UserID: owner, TrickIds: trickIDs,
	})
	if err != nil {
		return nil, fmt.Errorf("review: criteria: %w", err)
	}
	if len(criteria) == 0 {
		// Nobody set a bar on anything practised here. Those tricks
		// still count as practice for the staleness tier.
		return nil, nil
	}
	graded, err := q.GradedTricksForSession(ctx, dbgen.GradedTricksForSessionParams{
		UserID: owner, SessionID: sessionID,
	})
	if err != nil {
		return nil, fmt.Errorf("review: graded tricks: %w", err)
	}
	already := make(map[pgtype.UUID]bool, len(graded))
	for _, id := range graded {
		already[id] = true
	}
	reviews, err := q.ListTrickReviewsForTricks(ctx, dbgen.ListTrickReviewsForTricksParams{
		UserID: owner, TrickIds: trickIDs,
	})
	if err != nil {
		return nil, fmt.Errorf("review: schedules: %w", err)
	}
	current := make(map[pgtype.UUID]dbgen.TrickReview, len(reviews))
	for _, r := range reviews {
		current[r.TrickID] = r
	}

	now := time.Now()
	var events []dbgen.TrickReviewEvent
	for _, c := range criteria {
		if already[c.TrickID] {
			continue
		}
		row, hasRow := current[c.TrickID]
		if hasRow && row.OptedOut {
			// The user took this trick out of review; practising
			// it is not an invitation to put it back.
			continue
		}
		bar := barFromCriterion(c)
		achieved, read := sessionValue(stats, c.TrickID, bar)
		if !read {
			// The session holds nothing this bar can read: catches
			// against a "ten minutes in total" bar, say, or the
			// other hand's logs for a one-sided one. Reading that
			// as zero would grade a miss and reset the interval of
			// a trick that was in fact practised, so it is left
			// ungraded until a log the bar can read turns up.
			continue
		}
		eventID, err := newV7()
		if err != nil {
			return nil, err
		}
		g := grading{
			EventID:   eventID,
			Owner:     owner,
			TrickID:   c.TrickID,
			Grade:     GradeFor(achieved, bar.Target, bar.Stat, bar.Comparator),
			Source:    dbgen.ReviewSourceDerived,
			SessionID: &sessionID,
			Achieved:  &achieved,
			Target:    &bar.Target,
		}
		if hasRow {
			g.Current = scheduleFromRow(row)
		}
		event, err := applyGrade(ctx, q, g, now)
		if err != nil {
			return nil, err
		}
		events = append(events, event)
	}
	return events, nil
}

// SetOptedOut takes a trick out of review, or puts it back. Opting out
// is kept here rather than on the trick, because what a user reviews is
// theirs, not a property of the pattern.
func (s *ReviewService) SetOptedOut(ctx context.Context, owner, trickID pgtype.UUID, optedOut bool) (Review, error) {
	if _, err := s.tricks.GetReadable(ctx, owner, trickID); err != nil {
		return Review{}, err
	}
	now := time.Now()
	if _, err := s.q.SetTrickReviewOptedOut(ctx, dbgen.SetTrickReviewOptedOutParams{
		UserID:  owner,
		TrickID: trickID,
		// Only used when there is no row yet: a trick opted out before
		// it was ever graded is due now, so putting it back in review
		// offers it straight away rather than hiding it for a cycle.
		DueAt:    requiredTimestamptz(now),
		OptedOut: optedOut,
		Now:      requiredTimestamptz(now),
	}); err != nil {
		return Review{}, fmt.Errorf("review: opt out: %w", err)
	}
	return s.Get(ctx, owner, trickID, defaultReviewHistory)
}

// FillReviewSlots resolves a plan's empty review slots from the review
// queue, in order, one trick each. On demand rather than at session
// start: the scheduler proposing entries is one thing, a plan rewriting
// itself the moment it is opened is another.
//
// Tricks already named by an entry of this plan are passed over, so
// filling the slots cannot ask for the same trick twice. A filled slot
// becomes an ordinary trick entry, so it can be reordered, given a bar
// or dropped like any other.
//
// Slots the review queue cannot fill are taken from the "Up next" queue
// instead, oldest first, and the trick leaves that queue as it arrives
// here: a user who saved tricks for their next session means them to be
// practised, and an empty review queue is no reason to leave the slots
// blank. Slots left over after both stay empty.
//
// A session with training constraints (#147) takes only the tricks that
// keep to them, from either source.
func (s *ReviewService) FillReviewSlots(ctx context.Context, owner, sessionID pgtype.UUID) ([]dbgen.PlanItem, error) {
	session, err := ownedSession(ctx, s.q, owner, sessionID)
	if err != nil {
		return nil, err
	}
	constraints, err := ParseConstraints(session.Constraints)
	if err != nil {
		return nil, err
	}
	items, err := s.q.ListPlanItems(ctx, sessionID)
	if err != nil {
		return nil, fmt.Errorf("review: plan entries: %w", err)
	}
	var slots []dbgen.PlanItem
	taken := map[pgtype.UUID]bool{}
	for _, it := range items {
		switch {
		case it.Kind == dbgen.PlanItemKindReviewSlot && !it.TrickID.Valid:
			slots = append(slots, it)
		case it.TrickID.Valid:
			taken[it.TrickID] = true
		}
	}
	if len(slots) == 0 {
		return nil, nil
	}
	// Ask for enough due tricks to fill the slots even if every trick
	// already in the plan comes back as due.
	due, err := s.DueConstrained(ctx, owner, time.Now(), int32(len(slots)+len(taken)), constraints)
	if err != nil {
		return nil, err
	}
	candidates := make([]slotCandidate, 0, len(due)+len(slots))
	for _, d := range due {
		candidates = append(candidates, slotCandidate{trickID: d.Trick.ID})
	}
	queued, err := s.upNextCandidates(ctx, owner, sessionID)
	if err != nil {
		return nil, err
	}
	queued, err = keepConstrainedRows(ctx, s.tricks, owner, constraints, queued,
		func(c slotCandidate) pgtype.UUID { return c.trickID }, 0)
	if err != nil {
		return nil, err
	}
	candidates = append(candidates, queued...)

	now := requiredTimestamptz(time.Now())
	filled := make([]dbgen.PlanItem, 0, len(slots))
	err = inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		next := 0
		for _, slot := range slots {
			for next < len(candidates) && taken[candidates[next].trickID] {
				next++
			}
			if next >= len(candidates) {
				return nil
			}
			candidate := candidates[next]
			next++
			item, err := q.ResolveReviewSlot(ctx, dbgen.ResolveReviewSlotParams{
				ID: slot.ID, TrickID: candidate.trickID, UpdatedAt: now, UpdatedBy: owner,
			})
			if err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					// Another request filled this slot first; its trick
					// is already in the plan, so leave it alone.
					continue
				}
				return fmt.Errorf("review: fill slot: %w", err)
			}
			// A trick pulled out of "Up next" is no longer waiting: it is
			// in this plan now.
			if candidate.queuedItemID.Valid {
				if err := q.SoftDeletePlanItem(ctx, dbgen.SoftDeletePlanItemParams{
					ID: candidate.queuedItemID, DeletedAt: now, DeletedBy: owner,
				}); err != nil {
					return fmt.Errorf("review: dequeue %s: %w", candidate.trickID, err)
				}
			}
			taken[candidate.trickID] = true
			filled = append(filled, item)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return filled, nil
}

// slotCandidate is a trick a review slot can be filled with:
// queuedItemID is set for one taken from the "Up next" queue, which is
// then dropped from it.
type slotCandidate struct {
	trickID      pgtype.UUID
	queuedItemID pgtype.UUID
}

// upNextCandidates are the tricks waiting in owner's "Up next" queue, in
// its order. Empty when there is no queue, and when the plan being
// filled is the queue itself, which would otherwise feed on its own
// entries.
func (s *ReviewService) upNextCandidates(ctx context.Context, owner, sessionID pgtype.UUID) ([]slotCandidate, error) {
	queue, err := s.q.GetUpNextSession(ctx, owner)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, fmt.Errorf("review: up next: %w", err)
	}
	if queue.ID == sessionID {
		return nil, nil
	}
	items, err := s.q.ListPlanItems(ctx, queue.ID)
	if err != nil {
		return nil, fmt.Errorf("review: up next entries: %w", err)
	}
	candidates := make([]slotCandidate, 0, len(items))
	for _, it := range items {
		if it.Kind != dbgen.PlanItemKindTrick || !it.TrickID.Valid {
			continue
		}
		candidates = append(candidates, slotCandidate{trickID: it.TrickID, queuedItemID: it.ID})
	}
	return candidates, nil
}

// grading is one grade about to be written: what it says, where it came
// from, and the schedule it applies to.
type grading struct {
	EventID   pgtype.UUID
	Owner     pgtype.UUID
	TrickID   pgtype.UUID
	Grade     dbgen.ReviewGrade
	Source    dbgen.ReviewSource
	LogID     *pgtype.UUID
	SessionID *pgtype.UUID
	Achieved  *float64
	Target    *float64
	// Current is the schedule before this grade, nil for a trick that
	// has never been graded.
	Current *ReviewSchedule
}

// applyGrade writes the schedule a grade produces and the event that
// records it. Both in one transaction: a schedule nobody can explain is
// worse than no schedule at all.
func applyGrade(ctx context.Context, q *dbgen.Queries, g grading, now time.Time) (dbgen.TrickReviewEvent, error) {
	next := NextSchedule(g.Current, g.Grade, now)
	ease, err := numericFromFloat64(next.Ease)
	if err != nil {
		return dbgen.TrickReviewEvent{}, fmt.Errorf("review: ease: %w", err)
	}
	stamp := requiredTimestamptz(now)
	if _, err := q.ScheduleTrickReview(ctx, dbgen.ScheduleTrickReviewParams{
		UserID:         g.Owner,
		TrickID:        g.TrickID,
		DueAt:          requiredTimestamptz(next.DueAt),
		IntervalDays:   pgtype.Int4{Int32: next.IntervalDays, Valid: true},
		Ease:           ease,
		Lapses:         next.Lapses,
		LastReviewedAt: stamp,
		CreatedAt:      stamp,
	}); err != nil {
		return dbgen.TrickReviewEvent{}, fmt.Errorf("review: schedule: %w", err)
	}
	achieved, err := optionalNumericFromFloat64(g.Achieved)
	if err != nil {
		return dbgen.TrickReviewEvent{}, fmt.Errorf("review: achieved: %w", err)
	}
	target, err := optionalNumericFromFloat64(g.Target)
	if err != nil {
		return dbgen.TrickReviewEvent{}, fmt.Errorf("review: target: %w", err)
	}
	params := dbgen.CreateTrickReviewEventParams{
		ID:                g.EventID,
		UserID:            g.Owner,
		TrickID:           g.TrickID,
		GradedAt:          stamp,
		Grade:             g.Grade,
		Source:            g.Source,
		Achieved:          achieved,
		Target:            target,
		IntervalDaysAfter: next.IntervalDays,
		EaseAfter:         ease,
		DueAtAfter:        requiredTimestamptz(next.DueAt),
		CreatedAt:         stamp,
	}
	if g.LogID != nil {
		params.LogID = *g.LogID
	}
	if g.SessionID != nil {
		params.SessionID = *g.SessionID
	}
	event, err := q.CreateTrickReviewEvent(ctx, params)
	if err != nil {
		return dbgen.TrickReviewEvent{}, fmt.Errorf("review: event: %w", err)
	}
	return event, nil
}

// currentSchedule reads the schedule a grade will build on, nil when the
// trick has none yet.
func (s *ReviewService) currentSchedule(ctx context.Context, q *dbgen.Queries, owner, trickID pgtype.UUID) (*ReviewSchedule, error) {
	row, err := q.GetTrickReview(ctx, dbgen.GetTrickReviewParams{UserID: owner, TrickID: trickID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("review: schedule: %w", err)
	}
	return scheduleFromRow(row), nil
}

// scheduleFromRow reads a stored row as a schedule. A row with no
// interval is a snooze and not a schedule, so it grades as a first
// grading would, and NextSchedule treats the nil the same way.
func scheduleFromRow(row dbgen.TrickReview) *ReviewSchedule {
	if !row.IntervalDays.Valid {
		return nil
	}
	schedule := &ReviewSchedule{
		IntervalDays: row.IntervalDays.Int32,
		Ease:         defaultEase,
		Lapses:       row.Lapses,
		DueAt:        row.DueAt.Time,
	}
	if ease := numericToFloat64(row.Ease); ease != nil {
		schedule.Ease = *ease
	}
	return schedule
}

func validateGrade(grade dbgen.ReviewGrade) error {
	switch grade {
	case dbgen.ReviewGradeFail, dbgen.ReviewGradeHard, dbgen.ReviewGradeGood, dbgen.ReviewGradeEasy:
		return nil
	default:
		return fmt.Errorf("%w: %q", ErrInvalidGrade, grade)
	}
}
