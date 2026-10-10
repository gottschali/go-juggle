package service

import (
	"context"
	"fmt"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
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
	Metric          dbgen.Metric
	TotalAttempts   int64
	TotalValue      *float64
	Best            *float64
	Mean            *float64
	LongestRun      *float64
	LastPracticedAt pgtype.Timestamptz
}

// TrickStats returns one MetricStats per metric the trick has logs for.
func (s *StatsService) TrickStats(ctx context.Context, owner, trickID pgtype.UUID) ([]MetricStats, error) {
	rows, err := s.q.TrickStats(ctx, dbgen.TrickStatsParams{TrickID: trickID, UserID: owner})
	if err != nil {
		return nil, fmt.Errorf("stats: trick stats: %w", err)
	}
	out := make([]MetricStats, len(rows))
	for i, r := range rows {
		rec, err := s.q.TrickRecords(ctx, dbgen.TrickRecordsParams{TrickID: trickID, UserID: owner, Metric: r.Metric})
		if err != nil {
			return nil, fmt.Errorf("stats: trick records (%s): %w", r.Metric, err)
		}
		out[i] = MetricStats{
			Metric:          r.Metric,
			TotalAttempts:   r.TotalAttempts,
			TotalValue:      numericToFloat64(r.TotalValue),
			Best:            numericToFloat64(r.Best),
			Mean:            numericToFloat64(r.Mean),
			LongestRun:      numericToFloat64(rec.LongestRun),
			LastPracticedAt: rec.LastPracticedAt,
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

// Snooze hides a trick owner can read from their practice suggestions
// for their configured number of days, returning until when.
func (s *StatsService) Snooze(ctx context.Context, owner, trickID pgtype.UUID) (time.Time, error) {
	settings, err := NewSettingsService(s.q).Get(ctx, owner)
	if err != nil {
		return time.Time{}, err
	}
	now := time.Now()
	until := now.AddDate(0, 0, int(settings.SnoozeDays))
	if err := s.q.DeleteExpiredSnoozes(ctx, dbgen.DeleteExpiredSnoozesParams{UserID: owner, Until: requiredTimestamptz(now)}); err != nil {
		return time.Time{}, fmt.Errorf("stats: clear expired snoozes: %w", err)
	}
	if _, err := s.q.SnoozeTrick(ctx, dbgen.SnoozeTrickParams{
		UserID: owner, TrickID: trickID, Until: requiredTimestamptz(until), CreatedAt: requiredTimestamptz(now),
	}); err != nil {
		return time.Time{}, fmt.Errorf("stats: snooze: %w", err)
	}
	return until, nil
}

// Unsnooze brings a snoozed trick back into owner's suggestions.
func (s *StatsService) Unsnooze(ctx context.Context, owner, trickID pgtype.UUID) error {
	if err := s.q.UnsnoozeTrick(ctx, dbgen.UnsnoozeTrickParams{UserID: owner, TrickID: trickID}); err != nil {
		return fmt.Errorf("stats: unsnooze: %w", err)
	}
	return nil
}
