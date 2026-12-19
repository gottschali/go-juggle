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

// StatsService composes profile_stats.sql's queries into what the trick
// detail page and practice-suggestions widget need.
type StatsService struct {
	q *dbgen.Queries
}

// NewStatsService constructs a StatsService.
func NewStatsService(q *dbgen.Queries) *StatsService {
	return &StatsService{q: q}
}

// MetricStats is one metric's rollup plus its personal record for a trick,
// joining TrickStats (the per-metric rollup) with TrickRecords (scoped to
// one metric per call, and the only one of the two that carries
// last_practiced_at).
type MetricStats struct {
	// Prop is the prop the logs count as; none for the ones that count as
	// none, and for the record across several tricks.
	Prop          dbgen.NullPropKind
	Metric        dbgen.Metric
	TotalAttempts int64
	TotalValue    *float64
	Best          *float64
	BestAt        pgtype.Timestamptz
	Mean          *float64
	// RecentMedian is the median attempt of the last ten logs; only for
	// one trick.
	RecentMedian    *float64
	LongestRun      *float64
	LastPracticedAt pgtype.Timestamptz
}

// TrickStats returns one MetricStats per prop and metric a trick owner
// can read has logs of theirs for: the prop changes the record (ADR 0014).
func (s *StatsService) TrickStats(ctx context.Context, owner, trickID pgtype.UUID) ([]MetricStats, error) {
	if _, err := readableTrick(ctx, s.q, owner, trickID); err != nil {
		return nil, err
	}
	rows, err := s.q.TrickStats(ctx, dbgen.TrickStatsParams{TrickID: trickID, UserID: owner})
	if err != nil {
		return nil, fmt.Errorf("stats: trick stats: %w", err)
	}
	out := make([]MetricStats, len(rows))
	for i, r := range rows {
		rec, err := s.q.TrickRecords(ctx, dbgen.TrickRecordsParams{TrickID: trickID, UserID: owner, Metric: r.Metric, Prop: r.Prop})
		if err != nil {
			return nil, fmt.Errorf("stats: trick records (%s): %w", r.Metric, err)
		}
		out[i] = MetricStats{
			Prop:            r.Prop,
			Metric:          r.Metric,
			TotalAttempts:   r.TotalAttempts,
			TotalValue:      numericToFloat64(r.TotalValue),
			Best:            numericToFloat64(r.Best),
			BestAt:          rec.BestAt,
			Mean:            numericToFloat64(r.Mean),
			RecentMedian:    numericToFloat64(rec.RecentMedian),
			LongestRun:      numericToFloat64(rec.LongestRun),
			LastPracticedAt: rec.LastPracticedAt,
		}
	}
	return out, nil
}

// CombinedStats returns one MetricStats per metric over several tricks
// at once, as if they were one: the record across every rotation of a
// pattern, say. Empty for no tricks.
func (s *StatsService) CombinedStats(ctx context.Context, owner pgtype.UUID, trickIDs []pgtype.UUID) ([]MetricStats, error) {
	if len(trickIDs) == 0 {
		return nil, nil
	}
	rows, err := s.q.TricksCombinedStats(ctx, dbgen.TricksCombinedStatsParams{TrickIds: trickIDs, UserID: owner})
	if err != nil {
		return nil, fmt.Errorf("stats: combined stats: %w", err)
	}
	out := make([]MetricStats, len(rows))
	for i, r := range rows {
		out[i] = MetricStats{
			Metric:          r.Metric,
			TotalAttempts:   r.TotalAttempts,
			TotalValue:      numericToFloat64(r.TotalValue),
			Best:            numericToFloat64(r.Best),
			BestAt:          r.BestAt,
			Mean:            numericToFloat64(r.Mean),
			LongestRun:      numericToFloat64(r.LongestRun),
			LastPracticedAt: r.LastPracticedAt,
		}
	}
	return out, nil
}

// GlobalStats returns the profile-level summary across all of owner's
// tricks.
func (s *StatsService) GlobalStats(ctx context.Context, owner pgtype.UUID) (dbgen.GlobalStatsRow, error) {
	row, err := s.q.GlobalStats(ctx, owner)
	if err != nil {
		return dbgen.GlobalStatsRow{}, fmt.Errorf("stats: global stats: %w", err)
	}
	return row, nil
}

// LeastRecentlyPracticed returns owner's tricks (owned, or readable and
// logged) ordered by staleness, never-logged first, for the
// practice-suggestions widget, which leaves out the snoozed ones.
func (s *StatsService) LeastRecentlyPracticed(ctx context.Context, owner pgtype.UUID, limit int32, excludeSnoozed bool) ([]dbgen.LeastRecentlyPracticedTricksRow, error) {
	rows, err := s.q.LeastRecentlyPracticedTricks(ctx, dbgen.LeastRecentlyPracticedTricksParams{UserID: owner, RowLimit: limit, ExcludeSnoozed: excludeSnoozed})
	if err != nil {
		return nil, fmt.Errorf("stats: least recently practiced: %w", err)
	}
	return rows, nil
}

// LeastRecentlyPracticedConstrained is LeastRecentlyPracticed kept to a
// session's training constraints (#147): the first limit stale tricks that
// fit. tricks reads what the constraints match against.
func (s *StatsService) LeastRecentlyPracticedConstrained(
	ctx context.Context, tricks ConstraintKeeper, owner pgtype.UUID, limit int32, excludeSnoozed bool, c *TrickConstraints,
) ([]dbgen.LeastRecentlyPracticedTricksRow, error) {
	if c == nil || !c.Narrows() {
		return s.LeastRecentlyPracticed(ctx, owner, limit, excludeSnoozed)
	}
	rows, err := s.LeastRecentlyPracticed(ctx, owner, constrainedFetchLimit, excludeSnoozed)
	if err != nil {
		return nil, err
	}
	return keepConstrainedRows(ctx, tricks, owner, c, rows,
		func(r dbgen.LeastRecentlyPracticedTricksRow) pgtype.UUID { return r.Trick.ID }, int(limit))
}

// Snooze hides a trick owner can read from their practice suggestions
// for their configured number of days, returning until when. A snooze is
// a push of the trick's review due date (#84): a trick with a schedule
// keeps its interval and ease, one without gets a due date and nothing
// else.
func (s *StatsService) Snooze(ctx context.Context, owner, trickID pgtype.UUID) (time.Time, error) {
	if _, err := readableTrick(ctx, s.q, owner, trickID); err != nil {
		return time.Time{}, err
	}
	settings, err := NewSettingsService(s.q).Get(ctx, owner)
	if err != nil {
		return time.Time{}, err
	}
	now := time.Now()
	until := now.AddDate(0, 0, int(settings.SnoozeDays))
	// trick_snoozes used to be pruned of expired rows here, because an
	// expired snooze hid nothing. A trick_review row with a due_at in
	// the past is the opposite -- a trick that is due -- so there is
	// nothing to clear.
	if _, err := s.q.SnoozeTrick(ctx, dbgen.SnoozeTrickParams{
		UserID: owner, TrickID: trickID, DueAt: requiredTimestamptz(until), CreatedAt: requiredTimestamptz(now),
	}); err != nil {
		return time.Time{}, fmt.Errorf("stats: snooze: %w", err)
	}
	return until, nil
}

// Unsnooze brings a snoozed trick back into owner's suggestions. A trick
// with no schedule loses its review row entirely; a graded one falls
// back to the due date its last grade set, rather than becoming due now.
// A trick that is also opted out keeps its row either way: see below.
func (s *StatsService) Unsnooze(ctx context.Context, owner, trickID pgtype.UUID) error {
	review, err := s.q.GetTrickReview(ctx, dbgen.GetTrickReviewParams{UserID: owner, TrickID: trickID})
	if errors.Is(err, pgx.ErrNoRows) {
		// Nothing is hiding this trick, so the end state asked for is
		// the one already in place.
		return nil
	}
	if err != nil {
		return fmt.Errorf("stats: unsnooze: read schedule: %w", err)
	}
	now := requiredTimestamptz(time.Now())
	if review.OptedOut && !review.IntervalDays.Valid {
		// UnsnoozeTrick drops an ungraded row, and an opt-out on a trick
		// that was never graded *is* an ungraded row, so deleting it
		// would quietly put the trick back into review. Lift the snooze
		// by making the trick due now instead -- there is no interval to
		// fall back on -- and leave the opt-out standing: taking a trick
		// out of review is a decision of its own, not a side effect of
		// undoing a snooze (#84).
		if _, err := s.q.SnoozeTrick(ctx, dbgen.SnoozeTrickParams{
			UserID: owner, TrickID: trickID, DueAt: now, CreatedAt: now,
		}); err != nil {
			return fmt.Errorf("stats: unsnooze: clear an opted-out snooze: %w", err)
		}
		return nil
	}
	if err := s.q.UnsnoozeTrick(ctx, dbgen.UnsnoozeTrickParams{UserID: owner, TrickID: trickID}); err != nil {
		return fmt.Errorf("stats: unsnooze: %w", err)
	}
	if err := s.q.RestoreTrickReviewDue(ctx, dbgen.RestoreTrickReviewDueParams{
		UserID: owner, TrickID: trickID, UpdatedAt: now,
	}); err != nil {
		return fmt.Errorf("stats: unsnooze: restore due: %w", err)
	}
	return nil
}
