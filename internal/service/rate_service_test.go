package service

import (
	"context"
	"math"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"
)

// logRun records one run as a single observation: a catch count, a
// duration, or (seconds and catches both set) a catch count with its time.
func logRun(t *testing.T, logs *PracticeLogService, owner, trickID pgtype.UUID, catches, seconds *float64) {
	t.Helper()
	p := CreateLogParams{
		ID: newTestUUID(t), TrickID: trickID, Grain: dbgen.GrainObservation, Attempts: 1, PerformedAt: time.Now(),
	}
	switch {
	case catches != nil:
		p.Metric, p.SumValue, p.MaxValue, p.MinValue, p.DurationSeconds = dbgen.MetricCatches, catches, catches, catches, seconds
	default:
		p.Metric, p.SumValue, p.MaxValue, p.MinValue = dbgen.MetricDuration, seconds, seconds, seconds
	}
	must.OK(logs.Create(context.Background(), owner, p))(t, "log %v catches, %v s", catches, seconds)
}

// The three rates and the order they override each other in: the pattern,
// the user's own both-ways runs, and a rate set by hand.
func TestRateService_SourcesOverrideInOrder(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q, pool)
	rates := NewRateService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	name := "rate-5-ball"
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: &name, Siteswap: "5"})
	require.NoError(t, err, "create trick")

	// Nothing logged yet: the pattern is all there is to go on.
	rate, err := rates.Get(ctx, owner.ID, trick.ID)
	require.NoError(t, err, "Get")
	assert.Equal(t, RateSourcePattern, rate.Source, "rate = %+v, want the pattern's %v", rate, PatternRate("5"))
	assert.InDelta(t, PatternRate("5"), rate.CatchesPerMinute, 1e-9)

	// Two runs measured both ways: 120 seconds and 400 catches, then 60
	// seconds and 180. 580 catches over 180 seconds is 193.3 a minute.
	for _, run := range []struct{ seconds, catches float64 }{{120, 400}, {60, 180}} {
		logRun(t, logs, owner.ID, trick.ID, new(run.catches), new(run.seconds))
	}
	// A run measured one way only says nothing about the rate, and
	// neither does one too short to convert.
	logRun(t, logs, owner.ID, trick.ID, new(999.0), nil)
	logRun(t, logs, owner.ID, trick.ID, nil, new(30.0))
	logRun(t, logs, owner.ID, trick.ID, new(400.0), new(4.0))

	rate = must.OK(rates.Get(ctx, owner.ID, trick.ID))(t, "Get after runs")
	assert.Equal(t, RateSourceRuns, rate.Source)
	assert.EqualValues(t, 2, rate.RunsMeasured)
	assert.LessOrEqual(t, math.Abs(rate.CatchesPerMinute-193.3), 0.05)
	assert.InDelta(t, PatternRate("5"), rate.Pattern, 1e-9)

	// A rate set by hand wins over both.
	rate = must.OK(rates.Set(ctx, owner.ID, trick.ID, 300))(t, "Set")
	assert.Equal(t, RateSourceManual, rate.Source)
	assert.InDelta(t, 300, rate.CatchesPerMinute, 1e-9)
	assert.InDelta(t, 300, rate.Manual, 1e-9)
	// Setting it again moves it rather than failing on the key.
	rate = must.OK(rates.Set(ctx, owner.ID, trick.ID, 280))(t)
	assert.InDelta(t, 280, rate.CatchesPerMinute, 1e-9, "Set again = %+v, %v; want 280", rate, err)
	for _, bad := range []float64{0, 9, 1201} {
		_, err := rates.Set(ctx, owner.ID, trick.ID, bad)
		require.ErrorIs(t, err, ErrRateOutOfRange, "Set(%v) = %v, want ErrRateOutOfRange", bad, err)
	}

	// Clearing it falls back to the measured runs.
	rate = must.OK(rates.Clear(ctx, owner.ID, trick.ID))(t, "Clear")
	assert.Equal(t, RateSourceRuns, rate.Source)
	assert.InDelta(t, 0, rate.Manual, 1e-9)
	// Clearing again is a no-op, not an error.
	must.OK(rates.Clear(ctx, owner.ID, trick.ID))(t, "Clear twice")
}

// A trick without a siteswap has no pattern to compute a rate from, and
// another user's runs never move this user's rate.
func TestRateService_NoPatternAndPerUser(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q, pool)
	rates := NewRateService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	other := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("rate-no-siteswap"))
	require.NoError(t, err, "create trick")

	rate, err := rates.Get(ctx, owner.ID, trick.ID)
	require.NoError(t, err, "Get")
	assert.False(t, rate.Known())
	assert.Equal(t, RateSourceNone, rate.Source)

	logRun(t, logs, owner.ID, trick.ID, new(150.0), new(60.0))
	rate = must.OK(rates.Get(ctx, owner.ID, trick.ID))(t)
	assert.Equal(t, RateSourceRuns, rate.Source, "rate from one run = %+v, %v; want 150 from the user's own run", rate, err)
	assert.InDelta(t, 150, rate.CatchesPerMinute, 1e-9, "rate from one run = %+v, %v; want 150 from the user's own run", rate, err)
	// The other user, who can read the trick through a public list, has
	// logged nothing, so they get no rate from this trick at all.
	shareOnList(t, NewListService(q, pool), owner.ID, trick.ID, dbgen.ListVisibilityPublic)
	rate = must.OK(rates.Get(ctx, other.ID, trick.ID))(t)
	assert.False(t, rate.Known(), "another user's rate = %+v, %v; want none", rate, err)
}

// A duration goal is met by catch counts and the other way round, read at
// the trick's rate and flagged as an estimate (#203).
func TestGoalProgress_ReadsTheOtherMetric(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q, pool)
	goals := NewGoalService(q)
	rates := NewRateService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	name := "rate-goals"
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: &name, Siteswap: "3"})
	require.NoError(t, err, "create trick")
	// 120 catches a minute by hand, so a two-minute run is 240 catches
	// and 300 catches is two and a half minutes.
	must.OK(rates.Set(ctx, owner.ID, trick.ID, 120))(t, "Set rate")
	logRun(t, logs, owner.ID, trick.ID, nil, new(120.0))

	catchesGoal, err := goals.Create(ctx, owner.ID, CreateGoalParams{
		ID: newTestUUID(t), TrickID: trick.ID,
		Target: &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Target: 200},
	})
	require.NoError(t, err, "create goal")
	views, err := goals.WithProgress(ctx, owner.ID, []dbgen.Goal{catchesGoal})
	require.NoError(t, err, "WithProgress")
	got := views[0]
	assert.NotNil(t, got.Current)
	assert.InDelta(t, 240, *got.Current, 1e-9)
	assert.True(t, got.Achieved)
	assert.True(t, got.Estimated)

	// The other direction: a 5-minute goal is still open on 300 catches
	// (two and a half minutes), and the figure says so.
	logRun(t, logs, owner.ID, trick.ID, new(300.0), nil)
	durationGoal, err := goals.Create(ctx, owner.ID, CreateGoalParams{
		ID: newTestUUID(t), TrickID: trick.ID,
		Target: &GoalTarget{Metric: dbgen.MetricDuration, Stat: dbgen.GoalStatBest, Target: 300},
	})
	require.NoError(t, err, "create duration goal")
	views = must.OK(goals.WithProgress(ctx, owner.ID, []dbgen.Goal{durationGoal}))(t, "WithProgress")
	// 300 catches converts to 150 seconds, which beats the 120 seconds
	// actually logged, so the estimate is what the goal reads.
	got = views[0]
	assert.NotNil(t, got.Current)
	assert.InDelta(t, 150, *got.Current, 1e-9)
	assert.False(t, got.Achieved)
	assert.True(t, got.Estimated)
}

// A run logged both ways is one log, and a total goal counts it once in
// either metric: by its own reading, not again through the rate (#203).
func TestGoalProgress_BothWaysRunCountsOnce(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q, pool)
	goals := NewGoalService(q)
	rates := NewRateService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	name := "rate-once"
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: &name, Siteswap: "3"})
	require.NoError(t, err, "create trick")
	must.OK(rates.Set(ctx, owner.ID, trick.ID, 120))(t, "Set rate")
	// 60 seconds and 150 catches, then 30 seconds timed alone (60
	// catches at 120 a minute).
	logRun(t, logs, owner.ID, trick.ID, new(150.0), new(60.0))
	logRun(t, logs, owner.ID, trick.ID, nil, new(30.0))

	for _, tc := range []struct {
		metric dbgen.Metric
		want   float64
	}{
		{dbgen.MetricDuration, 90}, // 60 + 30, the catches not converted on top
		{dbgen.MetricCatches, 210}, // 150 + 60 estimated from the 30 seconds
	} {
		goal, err := goals.Create(ctx, owner.ID, CreateGoalParams{
			ID: newTestUUID(t), TrickID: trick.ID,
			Target: &GoalTarget{Metric: tc.metric, Stat: dbgen.GoalStatTotal, Target: 1000},
		})
		require.NoError(t, err, "create goal")
		views := must.OK(goals.WithProgress(ctx, owner.ID, []dbgen.Goal{goal}))(t, "WithProgress")
		got := views[0].Current
		assert.NotNil(t, got, "%s total = %v, want %v", tc.metric, got, tc.want)
		assert.LessOrEqual(t, math.Abs(*got-tc.want), 1e-9, "%s total = %v, want %v", tc.metric, got, tc.want)
	}
}
