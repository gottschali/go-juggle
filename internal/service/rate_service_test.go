package service

import (
	"context"
	"errors"
	"math"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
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
	if _, err := logs.Create(context.Background(), owner, p); err != nil {
		t.Fatalf("log %v catches, %v s: %v", catches, seconds, err)
	}
}

// The three rates and the order they override each other in: the pattern,
// the user's own both-ways runs, and a rate set by hand.
func TestRateService_SourcesOverrideInOrder(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q)
	rates := NewRateService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	name := uniqueName(t, "rate-5-ball")
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: &name, Siteswap: "5"})
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}

	// Nothing logged yet: the pattern is all there is to go on.
	rate, err := rates.Get(ctx, owner.ID, trick.ID)
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if rate.Source != RateSourcePattern || rate.CatchesPerMinute != PatternRate("5") {
		t.Errorf("rate = %+v, want the pattern's %v", rate, PatternRate("5"))
	}

	// Two runs measured both ways: 120 seconds and 400 catches, then 60
	// seconds and 180. 580 catches over 180 seconds is 193.3 a minute.
	for _, run := range []struct{ seconds, catches float64 }{{120, 400}, {60, 180}} {
		logRun(t, logs, owner.ID, trick.ID, ptr(run.catches), ptr(run.seconds))
	}
	// A run measured one way only says nothing about the rate, and
	// neither does one too short to convert.
	logRun(t, logs, owner.ID, trick.ID, ptr[float64](999), nil)
	logRun(t, logs, owner.ID, trick.ID, nil, ptr[float64](30))
	logRun(t, logs, owner.ID, trick.ID, ptr[float64](400), ptr[float64](4))

	rate, err = rates.Get(ctx, owner.ID, trick.ID)
	if err != nil {
		t.Fatalf("Get after runs: %v", err)
	}
	if rate.Source != RateSourceRuns || rate.RunsMeasured != 2 || math.Abs(rate.CatchesPerMinute-193.3) > 0.05 {
		t.Errorf("measured rate = %+v, want 193.3 over 2 runs", rate)
	}
	if rate.Pattern != PatternRate("5") {
		t.Errorf("pattern rate = %v, want it kept alongside the measured one", rate.Pattern)
	}

	// A rate set by hand wins over both.
	rate, err = rates.Set(ctx, owner.ID, trick.ID, 300)
	if err != nil {
		t.Fatalf("Set: %v", err)
	}
	if rate.Source != RateSourceManual || rate.CatchesPerMinute != 300 || rate.Manual != 300 {
		t.Errorf("rate after Set = %+v, want 300 set by hand", rate)
	}
	// Setting it again moves it rather than failing on the key.
	if rate, err = rates.Set(ctx, owner.ID, trick.ID, 280); err != nil || rate.CatchesPerMinute != 280 {
		t.Errorf("Set again = %+v, %v; want 280", rate, err)
	}
	for _, bad := range []float64{0, 9, 1201} {
		if _, err := rates.Set(ctx, owner.ID, trick.ID, bad); !errors.Is(err, ErrRateOutOfRange) {
			t.Errorf("Set(%v) = %v, want ErrRateOutOfRange", bad, err)
		}
	}

	// Clearing it falls back to the measured runs.
	rate, err = rates.Clear(ctx, owner.ID, trick.ID)
	if err != nil {
		t.Fatalf("Clear: %v", err)
	}
	if rate.Source != RateSourceRuns || rate.Manual != 0 {
		t.Errorf("rate after Clear = %+v, want the measured rate back", rate)
	}
	// Clearing again is a no-op, not an error.
	if _, err := rates.Clear(ctx, owner.ID, trick.ID); err != nil {
		t.Errorf("Clear twice: %v", err)
	}
}

// A trick without a siteswap has no pattern to compute a rate from, and
// another user's runs never move this user's rate.
func TestRateService_NoPatternAndPerUser(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q)
	rates := NewRateService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	other := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named(uniqueName(t, "rate-no-siteswap")))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}

	rate, err := rates.Get(ctx, owner.ID, trick.ID)
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if rate.Known() || rate.Source != RateSourceNone {
		t.Errorf("rate = %+v, want none for a trick with no siteswap", rate)
	}

	logRun(t, logs, owner.ID, trick.ID, ptr[float64](150), ptr[float64](60))
	if rate, err = rates.Get(ctx, owner.ID, trick.ID); err != nil || rate.Source != RateSourceRuns || rate.CatchesPerMinute != 150 {
		t.Errorf("rate from one run = %+v, %v; want 150 from the user's own run", rate, err)
	}
	// The other user has logged nothing, so they get no rate from this
	// trick at all.
	if rate, err = rates.Get(ctx, other.ID, trick.ID); err != nil || rate.Known() {
		t.Errorf("another user's rate = %+v, %v; want none", rate, err)
	}
}

// A duration goal is met by catch counts and the other way round, read at
// the trick's rate and flagged as an estimate (#203).
func TestGoalProgress_ReadsTheOtherMetric(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q)
	goals := NewGoalService(q)
	rates := NewRateService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	name := uniqueName(t, "rate-goals")
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: &name, Siteswap: "3"})
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	// 120 catches a minute by hand, so a two-minute run is 240 catches
	// and 300 catches is two and a half minutes.
	if _, err := rates.Set(ctx, owner.ID, trick.ID, 120); err != nil {
		t.Fatalf("Set rate: %v", err)
	}
	logRun(t, logs, owner.ID, trick.ID, nil, ptr[float64](120))

	catchesGoal, err := goals.Create(ctx, owner.ID, CreateGoalParams{
		ID: newTestUUID(t), TrickID: trick.ID,
		Target: &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Comparator: dbgen.ComparatorGte, Target: 200},
	})
	if err != nil {
		t.Fatalf("create goal: %v", err)
	}
	views, err := goals.WithProgress(ctx, owner.ID, []dbgen.Goal{catchesGoal})
	if err != nil {
		t.Fatalf("WithProgress: %v", err)
	}
	if got := views[0]; got.Current == nil || *got.Current != 240 || !got.Achieved || !got.Estimated {
		t.Errorf("catches goal from a duration log = %+v, want an estimated 240 and achieved", got)
	}

	// The other direction: a 5-minute goal is still open on 300 catches
	// (two and a half minutes), and the figure says so.
	logRun(t, logs, owner.ID, trick.ID, ptr[float64](300), nil)
	durationGoal, err := goals.Create(ctx, owner.ID, CreateGoalParams{
		ID: newTestUUID(t), TrickID: trick.ID,
		Target: &GoalTarget{Metric: dbgen.MetricDuration, Stat: dbgen.GoalStatBest, Comparator: dbgen.ComparatorGte, Target: 300},
	})
	if err != nil {
		t.Fatalf("create duration goal: %v", err)
	}
	views, err = goals.WithProgress(ctx, owner.ID, []dbgen.Goal{durationGoal})
	if err != nil {
		t.Fatalf("WithProgress: %v", err)
	}
	// 300 catches converts to 150 seconds, which beats the 120 seconds
	// actually logged, so the estimate is what the goal reads.
	if got := views[0]; got.Current == nil || *got.Current != 150 || got.Achieved || !got.Estimated {
		t.Errorf("duration goal = %+v, want an estimated 150 seconds, still open", got)
	}
}

// A run logged both ways is one log, and a total goal counts it once in
// either metric: by its own reading, not again through the rate (#203).
func TestGoalProgress_BothWaysRunCountsOnce(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q)
	goals := NewGoalService(q)
	rates := NewRateService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	name := uniqueName(t, "rate-once")
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: &name, Siteswap: "3"})
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	if _, err := rates.Set(ctx, owner.ID, trick.ID, 120); err != nil {
		t.Fatalf("Set rate: %v", err)
	}
	// 60 seconds and 150 catches, then 30 seconds timed alone (60
	// catches at 120 a minute).
	logRun(t, logs, owner.ID, trick.ID, ptr[float64](150), ptr[float64](60))
	logRun(t, logs, owner.ID, trick.ID, nil, ptr[float64](30))

	for _, tc := range []struct {
		metric dbgen.Metric
		want   float64
	}{
		{dbgen.MetricDuration, 90}, // 60 + 30, the catches not converted on top
		{dbgen.MetricCatches, 210}, // 150 + 60 estimated from the 30 seconds
	} {
		goal, err := goals.Create(ctx, owner.ID, CreateGoalParams{
			ID: newTestUUID(t), TrickID: trick.ID,
			Target: &GoalTarget{Metric: tc.metric, Stat: dbgen.GoalStatTotal, Comparator: dbgen.ComparatorGte, Target: 1000},
		})
		if err != nil {
			t.Fatalf("create goal: %v", err)
		}
		views, err := goals.WithProgress(ctx, owner.ID, []dbgen.Goal{goal})
		if err != nil {
			t.Fatalf("WithProgress: %v", err)
		}
		if got := views[0].Current; got == nil || math.Abs(*got-tc.want) > 1e-9 {
			t.Errorf("%s total = %v, want %v", tc.metric, got, tc.want)
		}
	}
}
