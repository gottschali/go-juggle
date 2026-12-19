package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"
)

func propOf(kind dbgen.PropKind) dbgen.NullPropKind {
	return dbgen.NullPropKind{PropKind: kind, Valid: true}
}

// bestByProp is TrickStats' best catches per prop, "" for the logs that
// count as none.
func bestByProp(t *testing.T, stats []MetricStats) map[dbgen.PropKind]float64 {
	t.Helper()
	out := map[dbgen.PropKind]float64{}
	for _, s := range stats {
		if s.Metric == dbgen.MetricCatches && s.Best != nil {
			out[s.Prop.PropKind] = *s.Best
		}
	}
	return out
}

// A log that does not say its prop counts as its trick's, and the prop
// changes the record (doc/adr/0014).
func TestProps_LogCountsAsTrickProp(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q, pool)
	stats := NewStatsService(q)
	ctx := context.Background()
	owner := createTestUser(t, q)
	trick := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "3"}))(t)

	logRun := func(p dbgen.NullPropKind, catches float64) {
		t.Helper()
		must.OK(logs.Create(ctx, owner.ID, CreateLogParams{
			ID: newTestUUID(t), TrickID: trick.ID, PerformedAt: time.Now(),
			Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation, Attempts: 1,
			SumValue: &catches, MaxValue: &catches, MinValue: &catches, Prop: p,
		}))(t)
	}
	logRun(dbgen.NullPropKind{}, 50)
	logRun(propOf(dbgen.PropKindClubs), 20)

	got := bestByProp(t, must.OK(stats.TrickStats(ctx, owner.ID, trick.ID))(t))
	assert.Equal(t, map[dbgen.PropKind]float64{"": 50, dbgen.PropKindClubs: 20}, got)

	// Saying the trick is done with balls makes the unsaid log a balls log.
	must.OK(tricks.Update(ctx, owner.ID, trick.ID, TrickFields{Siteswap: "3", Prop: propOf(dbgen.PropKindBalls)}))(t)
	got = bestByProp(t, must.OK(stats.TrickStats(ctx, owner.ID, trick.ID))(t))
	assert.Equal(t, map[dbgen.PropKind]float64{dbgen.PropKindBalls: 50, dbgen.PropKindClubs: 20}, got)
}

// Balls and clubs of one trick are two summaries; a second one of the same
// prop is still refused.
func TestProps_SummaryPerProp(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)
	trick := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "3"}))(t)

	summary := func(p dbgen.NullPropKind) error {
		total := 100.0
		_, err := logs.Create(ctx, owner.ID, CreateLogParams{
			ID: newTestUUID(t), TrickID: trick.ID, PerformedAt: time.Now(),
			Metric: dbgen.MetricCatches, Grain: dbgen.GrainSummary, Attempts: 5,
			SumValue: &total, Prop: p,
		})
		return err
	}
	require.NoError(t, summary(propOf(dbgen.PropKindBalls)))
	require.NoError(t, summary(propOf(dbgen.PropKindClubs)))
	require.ErrorIs(t, summary(propOf(dbgen.PropKindClubs)), ErrLogConflict)
}

// A merged trick's unsaid logs keep counting as its prop on the target.
func TestProps_MergeKeepsTheSourceProp(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q, pool)
	stats := NewStatsService(q)
	ctx := context.Background()
	owner := createTestUser(t, q)
	clubs := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: new("Club cascade"), Siteswap: "3", Prop: propOf(dbgen.PropKindClubs)}))(t)
	target := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: new("Cascade"), Siteswap: "3"}))(t)
	catches := 30.0
	must.OK(logs.Create(ctx, owner.ID, CreateLogParams{
		ID: newTestUUID(t), TrickID: clubs.ID, PerformedAt: time.Now(),
		Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation, Attempts: 1,
		SumValue: &catches, MaxValue: &catches, MinValue: &catches,
	}))(t)

	must.OK(tricks.Merge(ctx, owner.ID, target.ID, []pgtype.UUID{clubs.ID}, TrickFields{Name: new("Cascade"), Siteswap: "3"}))(t)
	got := bestByProp(t, must.OK(stats.TrickStats(ctx, owner.ID, target.ID))(t))
	assert.Equal(t, map[dbgen.PropKind]float64{dbgen.PropKindClubs: 30}, got)
}

// A best with one prop is no record over another prop's.
func TestProps_RecordWithinProp(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)
	trick := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "3", Prop: propOf(dbgen.PropKindClubs)}))(t)
	logRun := func(p dbgen.NullPropKind, catches float64) dbgen.PracticeLog {
		t.Helper()
		return must.OK(logs.Create(ctx, owner.ID, CreateLogParams{
			ID: newTestUUID(t), TrickID: trick.ID, PerformedAt: time.Now(),
			Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation, Attempts: 1,
			SumValue: &catches, MaxValue: &catches, MinValue: &catches, Prop: p,
		}))(t)
	}
	logRun(dbgen.NullPropKind{}, 30)
	balls := logRun(propOf(dbgen.PropKindBalls), 50)
	assert.Empty(t, must.OK(q.PreviousAchievementRecords(ctx, balls.ID))(t), "the clubs run counted as a balls best")
	clubs := logRun(propOf(dbgen.PropKindClubs), 40)
	records := must.OK(q.PreviousAchievementRecords(ctx, clubs.ID))(t)
	require.Len(t, records, 1)
	assert.InDelta(t, 30.0, *numericToFloat64(records[0].Best), 0, "the unsaid run counts as the trick's clubs")
}

// A goal with a prop counts only the logs that count as it; without one,
// every log of the trick.
func TestProps_GoalCountsItsProp(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q, pool)
	goals := NewGoalService(q)
	ctx := context.Background()
	owner := createTestUser(t, q)
	trick := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "3", Prop: propOf(dbgen.PropKindBalls)}))(t)
	logRun := func(p dbgen.NullPropKind, catches float64) {
		t.Helper()
		must.OK(logs.Create(ctx, owner.ID, CreateLogParams{
			ID: newTestUUID(t), TrickID: trick.ID, PerformedAt: time.Now(),
			Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation, Attempts: 1,
			SumValue: &catches, MaxValue: &catches, MinValue: &catches, Prop: p,
		}))(t)
	}
	logRun(dbgen.NullPropKind{}, 50) // counts as the trick's balls
	logRun(propOf(dbgen.PropKindClubs), 20)

	goal := func(p dbgen.NullPropKind) dbgen.Goal {
		t.Helper()
		return must.OK(goals.Create(ctx, owner.ID, CreateGoalParams{
			ID: newTestUUID(t), TrickID: trick.ID, Prop: p,
			Target: &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Target: 30},
		}))(t)
	}
	views := must.OK(goals.WithProgress(ctx, owner.ID, []dbgen.Goal{
		goal(propOf(dbgen.PropKindClubs)), goal(propOf(dbgen.PropKindBalls)), goal(dbgen.NullPropKind{}),
	}))(t)
	require.Len(t, views, 3)
	assert.InDelta(t, 20.0, *views[0].Current, 0, "clubs")
	assert.False(t, views[0].Achieved, "20 clubs catches met a 30 catch clubs goal")
	assert.InDelta(t, 50.0, *views[1].Current, 0, "the unsaid run counts as balls")
	assert.InDelta(t, 50.0, *views[2].Current, 0, "a goal without a prop reads every log")

	achieved := must.OK(goals.Achievements(ctx, owner.ID))(t)
	for _, a := range achieved {
		assert.NotEqual(t, views[0].ID, a.Goal.ID, "the clubs goal was replayed as met")
	}
}

// A bar with a prop reads only that prop's logs of the session.
func TestProps_BarReadsItsProp(t *testing.T) {
	trick := newV7()
	stats := []dbgen.SessionTrickStatsRow{
		{TrickID: trick, Metric: dbgen.MetricCatches, Prop: propOf(dbgen.PropKindBalls), Best: num(t, 50), Total: num(t, 50), Attempts: 1},
		{TrickID: trick, Metric: dbgen.MetricCatches, Prop: propOf(dbgen.PropKindClubs), Best: num(t, 20), Total: num(t, 20), Attempts: 1},
	}
	clubs := dbgen.PropKindClubs
	bar := Bar{Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatBest, Comparator: dbgen.ComparatorGte, Target: 30}
	value, _ := sessionValue(stats, trick, bar)
	assert.InDelta(t, 50.0, value, 0, "a bar without a prop reads every log")
	bar.Prop = &clubs
	value, _ = sessionValue(stats, trick, bar)
	assert.InDelta(t, 20.0, value, 0, "a clubs bar reads only the clubs logs")
}

// Editing a log's prop moves it to the other prop's records, and editing a
// goal's prop changes which logs count towards it.
func TestProps_EditLogAndGoalProp(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q, pool)
	goals := NewGoalService(q)
	stats := NewStatsService(q)
	ctx := context.Background()
	owner := createTestUser(t, q)
	trick := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "3"}))(t)
	catches := 50.0
	run := must.OK(logs.Create(ctx, owner.ID, CreateLogParams{
		ID: newTestUUID(t), TrickID: trick.ID, PerformedAt: time.Now(),
		Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation, Attempts: 1,
		SumValue: &catches, MaxValue: &catches, MinValue: &catches,
	}))(t)
	goal := must.OK(goals.Create(ctx, owner.ID, CreateGoalParams{
		ID: newTestUUID(t), TrickID: trick.ID, Prop: propOf(dbgen.PropKindBalls),
		Target: &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Target: 30},
	}))(t)
	progress := func() *float64 {
		t.Helper()
		views := must.OK(goals.WithProgress(ctx, owner.ID, []dbgen.Goal{goal}))(t)
		return views[0].Current
	}
	assert.Nil(t, progress(), "an unsaid run on a trick without a prop counted as balls")

	must.OK(logs.Update(ctx, owner.ID, run.ID, UpdateLogParams{
		Attempts: 1, SumValue: &catches, MaxValue: &catches, MinValue: &catches,
		PerformedAt: run.PerformedAt.Time, Prop: propOf(dbgen.PropKindBalls),
	}))(t)
	got := bestByProp(t, must.OK(stats.TrickStats(ctx, owner.ID, trick.ID))(t))
	assert.Equal(t, map[dbgen.PropKind]float64{dbgen.PropKindBalls: 50}, got)
	assert.InDelta(t, 50.0, *progress(), 0)

	goal = must.OK(goals.Update(ctx, owner.ID, goal.ID, UpdateGoalParams{
		Stat: dbgen.GoalStatBest, Target: 30, Prop: propOf(dbgen.PropKindClubs),
	}))(t)
	assert.Nil(t, progress(), "a balls run counted towards a clubs goal")
}
