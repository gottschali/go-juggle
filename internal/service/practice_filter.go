package service

import (
	"context"
	"errors"
	"fmt"
	"math"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

// PracticeFilter matches owned tricks against the user's own practice history.
type PracticeFilter struct {
	Record    *PracticeRecordFilter `json:"record,omitempty"`
	Practiced *PracticedFilter      `json:"practiced,omitempty"`
}

// PracticeRecordFilter uses an inclusive range around the all-time best.
type PracticeRecordFilter struct {
	Metric string   `json:"metric" enum:"catches,duration"`
	Side   string   `json:"side,omitempty" enum:"left,right"`
	Min    *float64 `json:"min,omitempty" minimum:"0"`
	Max    *float64 `json:"max,omitempty" minimum:"0"`
}

// PracticedFilter matches log times in a half-open interval. Not-since
// includes never-practiced tricks.
type PracticedFilter struct {
	Mode  string     `json:"mode" enum:"during,not-since,never"`
	From  *time.Time `json:"from,omitempty" doc:"Inclusive lower bound"`
	Until *time.Time `json:"until,omitempty" doc:"Exclusive upper bound"`
}

// ErrInvalidPracticeFilter wraps why a practice criterion was rejected.
var ErrInvalidPracticeFilter = errors.New("invalid practice filter")

// MatchTricksByPractice returns the owned tricks matching every practice criterion.
func (s *StatsService) MatchTricksByPractice(ctx context.Context, userID pgtype.UUID, filter PracticeFilter) ([]pgtype.UUID, error) {
	params := dbgen.MatchTricksByPracticeParams{UserID: userID}
	if record := filter.Record; record != nil {
		metric := dbgen.Metric(record.Metric)
		side := dbgen.HandSide(record.Side)
		if metric != dbgen.MetricCatches && metric != dbgen.MetricDuration {
			return nil, fmt.Errorf("%w: choose catches or duration", ErrInvalidPracticeFilter)
		}
		if side != "" && side != dbgen.HandSideLeft && side != dbgen.HandSideRight {
			return nil, fmt.Errorf("%w: choose left or right hand", ErrInvalidPracticeFilter)
		}
		if record.Min != nil && record.Max != nil && *record.Min > *record.Max {
			return nil, fmt.Errorf("%w: record minimum must be at most the maximum", ErrInvalidPracticeFilter)
		}
		params.RecordMetric = dbgen.NullMetric{Metric: metric, Valid: true}
		params.RecordSide = dbgen.NullHandSide{HandSide: side, Valid: side != ""}
		for _, bound := range []struct {
			value *float64
			dest  *pgtype.Numeric
		}{{record.Min, &params.RecordMin}, {record.Max, &params.RecordMax}} {
			if bound.value == nil {
				continue
			}
			value := *bound.value
			if value < 0 || math.IsNaN(value) || math.IsInf(value, 0) {
				return nil, fmt.Errorf("%w: record bounds must be finite and nonnegative", ErrInvalidPracticeFilter)
			}
			numeric, err := numericFromFloat64(value)
			if err != nil {
				return nil, fmt.Errorf("%w: %w", ErrInvalidPracticeFilter, err)
			}
			*bound.dest = numeric
		}
	}
	if practiced := filter.Practiced; practiced != nil {
		switch practiced.Mode {
		case "during":
			if practiced.From == nil && practiced.Until == nil ||
				practiced.From != nil && practiced.Until != nil && !practiced.From.Before(*practiced.Until) {
				return nil, fmt.Errorf("%w: provide an ordered practice interval with at least one bound", ErrInvalidPracticeFilter)
			}
		case "not-since":
			if practiced.From == nil || practiced.Until != nil {
				return nil, fmt.Errorf("%w: not since requires a single start date", ErrInvalidPracticeFilter)
			}
		case "never":
			if practiced.From != nil || practiced.Until != nil {
				return nil, fmt.Errorf("%w: never practiced takes no dates", ErrInvalidPracticeFilter)
			}
		default:
			return nil, fmt.Errorf("%w: unknown practice mode", ErrInvalidPracticeFilter)
		}
		params.PracticeMode = practiced.Mode
		params.PracticedFrom = optionalTimestamptz(practiced.From)
		params.PracticedUntil = optionalTimestamptz(practiced.Until)
	}
	return s.q.MatchTricksByPractice(ctx, params)
}
