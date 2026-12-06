package service

import (
	"slices"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestBothHandsTargets(t *testing.T) {
	f := newReviewFixture(t)
	goals := NewGoalService(f.q)
	both := dbgen.HandSideBoth
	makeSide := func(side dbgen.HandSide) dbgen.NullHandSide {
		return dbgen.NullHandSide{HandSide: side, Valid: side != ""}
	}
	bar := Bar{
		Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatBest,
		Comparator: dbgen.ComparatorGte, Side: &both, Target: 50,
	}
	must.OK(f.criteria.Set(f.ctx, f.owner, newTestUUID(t), f.trick, bar))(t)
	goal := must.OK(goals.Create(f.ctx, f.owner, CreateGoalParams{
		ID: newTestUUID(t), TrickID: f.trick, Side: makeSide(both),
		Target: &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Target: 50},
	}))(t)
	plan := must.OK(f.plans.UpNext(f.ctx, f.owner))(t)
	must.OK(f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &f.trick,
	}))(t)
	start := time.Now().UTC().Truncate(time.Second).Add(-time.Hour)
	must.OK(f.plans.Start(f.ctx, f.owner, plan.ID, start))(t)
	log := func(side dbgen.HandSide, value float64, minute int) CreateLogParams {
		return CreateLogParams{
			ID: newTestUUID(t), SessionID: plan.ID, TrickID: f.trick, Metric: dbgen.MetricCatches,
			Grain: dbgen.GrainObservation, Attempts: 1, Side: makeSide(side),
			SumValue: &value, MaxValue: &value, MinValue: &value,
			PerformedAt: start.Add(time.Duration(minute) * time.Minute),
		}
	}
	entry := func() EntryView {
		t.Helper()
		return must.OK(f.plans.Entries(f.ctx, f.owner, plan.ID))(t)[0]
	}
	view := func() GoalView {
		t.Helper()
		return must.OK(goals.WithProgress(f.ctx, f.owner, []dbgen.Goal{goal}))(t)[0]
	}

	_, err := f.logs.Create(f.ctx, f.owner, log(both, 150, 0))
	require.ErrorIs(t, err, ErrInvalidLog)
	must.OK(f.logs.Create(f.ctx, f.owner, log(dbgen.HandSideLeft, 80, 1)))(t)
	must.OK(f.logs.Create(f.ctx, f.owner, log("", 100, 2)))(t)
	assert.False(t, entry().Done)
	assert.Nil(t, view().Current)

	must.OK(f.logs.Create(f.ctx, f.owner, log(dbgen.HandSideRight, 40, 3)))(t)
	assert.False(t, entry().Done)
	assert.InDelta(t, 40, entry().Progress.Achieved, 1e-9)
	assert.False(t, view().Achieved)

	reached := log(dbgen.HandSideRight, 50, 4)
	must.OK(f.logs.Create(f.ctx, f.owner, reached))(t)
	assert.True(t, entry().Done)
	assert.InDelta(t, 50, entry().Progress.Achieved, 1e-9)
	scored := view()
	assert.True(t, scored.Achieved)
	require.NotNil(t, scored.Current)
	assert.InDelta(t, 50, *scored.Current, 1e-9)

	logs := must.OK(f.logs.ListByTrick(f.ctx, f.owner, f.trick, 20))(t)
	slices.Reverse(logs)
	at, ok := achievedSince(goal, logs, 0)
	assert.True(t, ok)
	assert.WithinDuration(t, reached.PerformedAt, at, time.Millisecond)

	events := must.OK(f.grade(plan.ID))(t)
	require.Len(t, events, 1)
	assert.Equal(t, dbgen.ReviewGradeHard, events[0].Grade)
}

func TestBothHandsLimitReadsHigherHand(t *testing.T) {
	f := newPlanFixture(t)
	both := dbgen.HandSideBoth
	plan := must.OK(f.plans.UpNext(f.ctx, f.owner))(t)
	must.OK(f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &f.trick,
		Bar: &Bar{Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatBest,
			Comparator: dbgen.ComparatorLte, Side: &both, Target: 50},
	}))(t)
	start := time.Now().Add(-time.Hour)
	must.OK(f.plans.Start(f.ctx, f.owner, plan.ID, start))(t)
	log := func(side dbgen.HandSide, catches float64) {
		t.Helper()
		must.OK(f.logs.Create(f.ctx, f.owner, CreateLogParams{
			ID: newTestUUID(t), SessionID: plan.ID, TrickID: f.trick,
			Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation, Attempts: 1,
			Side: dbgen.NullHandSide{HandSide: side, Valid: true}, PerformedAt: start,
			SumValue: &catches, MaxValue: &catches, MinValue: &catches,
		}))(t)
	}
	log(dbgen.HandSideLeft, 40)
	assert.False(t, f.entry(plan.ID).Progress.Met)
	assert.False(t, f.entry(plan.ID).Progress.Breached)
	log(dbgen.HandSideRight, 30)
	assert.True(t, f.entry(plan.ID).Progress.Met)
	assert.False(t, f.entry(plan.ID).Done)
	log(dbgen.HandSideLeft, 60)
	assert.True(t, f.entry(plan.ID).Progress.Breached)
	assert.InDelta(t, 60, f.entry(plan.ID).Progress.Achieved, 1e-9)
}
