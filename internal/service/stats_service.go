package service

import (
	"context"
	"fmt"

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
	Consistency     *float64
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
			Consistency:     numericToFloat64(r.Consistency),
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

// LeastRecentlyPracticed returns owner's tricks ordered by staleness
// (never-logged first), for the practice-suggestions widget.
func (s *StatsService) LeastRecentlyPracticed(ctx context.Context, owner pgtype.UUID, limit int32) ([]dbgen.LeastRecentlyPracticedTricksRow, error) {
	rows, err := s.q.LeastRecentlyPracticedTricks(ctx, dbgen.LeastRecentlyPracticedTricksParams{OwnerID: owner, Limit: limit})
	if err != nil {
		return nil, fmt.Errorf("stats: least recently practiced: %w", err)
	}
	return rows, nil
}
