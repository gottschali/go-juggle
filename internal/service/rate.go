package service

import (
	"context"
	"fmt"
	"math"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/pkg/siteswap"
	"github.com/jackc/pgx/v5/pgtype"
)

// Catches and a duration are two readings of the same run, and a rate in
// catches per minute converts one into the other (#203, docs/adr/0003).
// Three rates can be in play for one trick, in order of authority:
//
//   - the rate the user set by hand (trick_rate),
//   - the rate their own runs show, from the runs they entered as both a
//     catch count and a duration,
//   - the rate the pattern runs at, computed from the siteswap
//     (pkg/siteswap/rate.go) and the same for everybody.
//
// Which one applies depends on what the conversion is for. Reading one
// user's own goal uses their own rate: it is the better estimate of what
// they juggle. Comparing users never does -- a shared rate keeps the
// ranking a ranking of the juggling rather than of the conversion -- so
// PatternRate is what any cross-user reading must use.
const (
	// MinConvertibleSeconds is the shortest run worth converting: the
	// first seconds of a run go on getting the pattern going, so below
	// this the rate says more about the start than about the juggling.
	MinConvertibleSeconds = 10
	// MinEstimateSeconds is where an estimated catch count is worth
	// showing. Between the two bounds a conversion is still made (a goal
	// has to be read one way or the other) but the figure is too rough to
	// put in front of the user as a number of catches.
	MinEstimateSeconds = 60
	// MinRate and MaxRate bound a rate the user sets by hand, matching
	// trick_rate's check constraint.
	MinRate = 10
	MaxRate = 1200
)

// RateSource says where a trick's rate came from, so the UI can say.
type RateSource string

const (
	// RateSourceNone is a trick with no rate at all: no siteswap to
	// compute one from, no runs measured both ways, nothing set.
	RateSourceNone RateSource = "none"
	// RateSourcePattern is the rate computed from the siteswap.
	RateSourcePattern RateSource = "pattern"
	// RateSourceRuns is the rate the user's own both-ways runs show.
	RateSourceRuns RateSource = "runs"
	// RateSourceManual is the rate the user set by hand.
	RateSourceManual RateSource = "manual"
)

// TrickRate is the conversion rate for one user and one trick: the rate
// in force plus each candidate, so the UI can show what it is based on
// and offer the others.
type TrickRate struct {
	// CatchesPerMinute is the rate in force, 0 when there is none.
	CatchesPerMinute float64
	Source           RateSource
	// Pattern is the shared rate of the trick's siteswap, 0 when the
	// trick has no siteswap (or a pattern that catches nothing). The only
	// rate a comparison between users may use.
	Pattern float64
	// Runs is the rate the user's own both-ways runs show, 0 when they
	// have none; RunsMeasured counts the runs behind it.
	Runs         float64
	RunsMeasured int64
	// Manual is the rate the user set by hand, 0 when they have not.
	Manual float64
}

// Known reports whether there is a rate to convert with.
func (r TrickRate) Known() bool { return r.CatchesPerMinute > 0 }

// EstimatedCatches is how many catches a run of the given length makes at
// rate, rounded to a whole catch. Not ok without a rate, or for a run too
// short for the rate to mean anything.
func EstimatedCatches(seconds, catchesPerMinute float64) (float64, bool) {
	if catchesPerMinute <= 0 || seconds < MinConvertibleSeconds {
		return 0, false
	}
	return math.Round(seconds * catchesPerMinute / 60), true
}

// EstimatedSeconds is how long a run of that many catches takes at rate,
// rounded to a whole second. Not ok without a rate, or when the catches
// work out to a run too short for the rate to mean anything -- the same
// floor as EstimatedCatches, read from the other side.
func EstimatedSeconds(catches, catchesPerMinute float64) (float64, bool) {
	if catchesPerMinute <= 0 {
		return 0, false
	}
	seconds := catches * 60 / catchesPerMinute
	if seconds < MinConvertibleSeconds {
		return 0, false
	}
	return math.Round(seconds), true
}

// ConvertMetric reads a value measured in from in the metric to, leaving
// it alone when the two are the same. Not ok when the conversion cannot
// be made.
func ConvertMetric(from, to dbgen.Metric, value, catchesPerMinute float64) (float64, bool) {
	switch {
	case from == to:
		return value, true
	case to == dbgen.MetricCatches:
		return EstimatedCatches(value, catchesPerMinute)
	default:
		return EstimatedSeconds(value, catchesPerMinute)
	}
}

// convertOptional is ConvertMetric for an optional value, nil when there
// is nothing to convert or the conversion cannot be made.
func convertOptional(from, to dbgen.Metric, value *float64, catchesPerMinute float64) *float64 {
	if value == nil {
		return nil
	}
	c, ok := ConvertMetric(from, to, *value, catchesPerMinute)
	if !ok {
		return nil
	}
	return &c
}

// otherMetric is the metric a value can also be read in: there are two,
// and each is the other's conversion.
func otherMetric(m dbgen.Metric) dbgen.Metric {
	if m == dbgen.MetricCatches {
		return dbgen.MetricDuration
	}
	return dbgen.MetricCatches
}

// PatternRate is the catches per minute of a siteswap, 0 for a notation
// that is not a pattern or catches nothing. This is the shared rate: the
// one a comparison across users is allowed to use.
func PatternRate(notation string) float64 {
	if notation == "" {
		return 0
	}
	s, err := siteswap.New(notation)
	if err != nil {
		return 0
	}
	return s.CatchesPerMinute
}

// trickRates resolves every candidate rate for owner's practice of each
// trick and picks the one with the most authority. Four queries whatever
// the number of tricks, so a page of goals can read them all at once;
// a trick that does not exist (or is not the owner's to read, which the
// handler layer checks) simply gets no rate.
func trickRates(ctx context.Context, q *dbgen.Queries, owner pgtype.UUID, trickIDs []pgtype.UUID) (map[pgtype.UUID]TrickRate, error) {
	rates := make(map[pgtype.UUID]TrickRate, len(trickIDs))
	for _, id := range trickIDs {
		rates[id] = TrickRate{Source: RateSourceNone}
	}
	if len(trickIDs) == 0 {
		return rates, nil
	}

	// The pattern rate, via each trick's siteswap.
	tricks, err := q.ListTricksByIDs(ctx, trickIDs)
	if err != nil {
		return nil, fmt.Errorf("rate: tricks: %w", err)
	}
	siteswapIDs := make([]pgtype.UUID, 0, len(tricks))
	for _, t := range tricks {
		if t.SiteswapID.Valid {
			siteswapIDs = append(siteswapIDs, t.SiteswapID)
		}
	}
	notations := map[pgtype.UUID]string{}
	if len(siteswapIDs) > 0 {
		rows, err := q.ListSiteswapNotations(ctx, siteswapIDs)
		if err != nil {
			return nil, fmt.Errorf("rate: siteswaps: %w", err)
		}
		for _, r := range rows {
			notations[r.ID] = r.Notation
		}
	}
	patterns := map[string]float64{}
	for _, t := range tricks {
		rate, ok := rates[t.ID]
		if !ok {
			continue
		}
		notation := notations[t.SiteswapID]
		if notation == "" {
			continue
		}
		cpm, seen := patterns[notation]
		if !seen {
			cpm = PatternRate(notation)
			patterns[notation] = cpm
		}
		rate.Pattern = cpm
		rates[t.ID] = rate
	}

	// The rate the owner's own both-ways runs show.
	minSeconds, err := numericFromFloat64(MinConvertibleSeconds)
	if err != nil {
		return nil, fmt.Errorf("rate: min seconds: %w", err)
	}
	measured, err := q.TrickRunRates(ctx, dbgen.TrickRunRatesParams{UserID: owner, TrickIds: trickIDs, MinSeconds: minSeconds})
	if err != nil {
		return nil, fmt.Errorf("rate: measured runs: %w", err)
	}
	for _, m := range measured {
		rate, ok := rates[m.TrickID]
		if !ok {
			continue
		}
		catches, seconds := numericToFloat64(m.Catches), numericToFloat64(m.Seconds)
		if m.Runs > 0 && catches != nil && seconds != nil && *seconds > 0 {
			perMinute := *catches * 60 / *seconds
			rate.Runs = math.Round(perMinute*10) / 10
			rate.RunsMeasured = m.Runs
		}
		rates[m.TrickID] = rate
	}

	// The rate the owner set by hand.
	manual, err := q.ListTrickRates(ctx, dbgen.ListTrickRatesParams{UserID: owner, TrickIds: trickIDs})
	if err != nil {
		return nil, fmt.Errorf("rate: manual: %w", err)
	}
	for _, m := range manual {
		rate, ok := rates[m.TrickID]
		if !ok {
			continue
		}
		if v := numericToFloat64(m.CatchesPerMinute); v != nil {
			rate.Manual = *v
		}
		rates[m.TrickID] = rate
	}

	for id, rate := range rates {
		switch {
		case rate.Manual > 0:
			rate.CatchesPerMinute, rate.Source = rate.Manual, RateSourceManual
		case rate.Runs > 0:
			rate.CatchesPerMinute, rate.Source = rate.Runs, RateSourceRuns
		case rate.Pattern > 0:
			rate.CatchesPerMinute, rate.Source = rate.Pattern, RateSourcePattern
		}
		rates[id] = rate
	}
	return rates, nil
}

// trickRate is trickRates for a single trick, the way the rate endpoint
// and a per-trick replay read it.
func trickRate(ctx context.Context, q *dbgen.Queries, owner, trickID pgtype.UUID) (TrickRate, error) {
	rates, err := trickRates(ctx, q, owner, []pgtype.UUID{trickID})
	if err != nil {
		return TrickRate{}, err
	}
	return rates[trickID], nil
}

// RateService reads and sets the conversion rate between catches and
// time for the tricks a user may read.
type RateService struct {
	q *dbgen.Queries
}

// NewRateService constructs a RateService.
func NewRateService(q *dbgen.Queries) *RateService {
	return &RateService{q: q}
}

// Get resolves a trick's rate for owner.
func (s *RateService) Get(ctx context.Context, owner, trickID pgtype.UUID) (TrickRate, error) {
	if _, err := readableTrick(ctx, s.q, owner, trickID); err != nil {
		return TrickRate{}, err
	}
	return trickRate(ctx, s.q, owner, trickID)
}

// ErrRateOutOfRange is returned for a hand-set rate no pattern runs at.
var ErrRateOutOfRange = fmt.Errorf("catches per minute must be between %d and %d", MinRate, MaxRate)

// Set records owner's own rate for a trick, overriding both the measured
// and the pattern rate.
func (s *RateService) Set(ctx context.Context, owner, trickID pgtype.UUID, catchesPerMinute float64) (TrickRate, error) {
	if catchesPerMinute < MinRate || catchesPerMinute > MaxRate {
		return TrickRate{}, ErrRateOutOfRange
	}
	if _, err := readableTrick(ctx, s.q, owner, trickID); err != nil {
		return TrickRate{}, err
	}
	value, err := numericFromFloat64(catchesPerMinute)
	if err != nil {
		return TrickRate{}, fmt.Errorf("rate: set: %w", err)
	}
	if _, err := s.q.UpsertTrickRate(ctx, dbgen.UpsertTrickRateParams{
		UserID:           owner,
		TrickID:          trickID,
		CatchesPerMinute: value,
		CreatedAt:        requiredTimestamptz(time.Now()),
	}); err != nil {
		return TrickRate{}, fmt.Errorf("rate: set: %w", err)
	}
	return trickRate(ctx, s.q, owner, trickID)
}

// Clear drops owner's hand-set rate, falling back to their runs or the
// pattern. Clearing a rate that was never set changes nothing.
func (s *RateService) Clear(ctx context.Context, owner, trickID pgtype.UUID) (TrickRate, error) {
	if _, err := readableTrick(ctx, s.q, owner, trickID); err != nil {
		return TrickRate{}, err
	}
	if err := s.q.DeleteTrickRate(ctx, dbgen.DeleteTrickRateParams{UserID: owner, TrickID: trickID}); err != nil {
		return TrickRate{}, fmt.Errorf("rate: clear: %w", err)
	}
	return trickRate(ctx, s.q, owner, trickID)
}
