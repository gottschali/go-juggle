package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
)

func TestGoalService_OwnershipEnforced(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	goals := NewGoalService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	other := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("goal-target"))
	require.NoError(t, err, "create trick")

	goal, err := goals.Create(ctx, owner.ID, CreateGoalParams{
		ID:      newTestUUID(t),
		TrickID: trick.ID,
		Target:  &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Target: 100},
	})
	require.NoError(t, err, "Create")

	_, err = goals.Update(ctx, other.ID, goal.ID, UpdateGoalParams{
		Stat: dbgen.GoalStatBest, Target: 200,
	})
	require.ErrorIs(t, err, ErrForbidden)
	err = goals.Delete(ctx, other.ID, goal.ID)
	require.ErrorIs(t, err, ErrForbidden)

	achieved, err := goals.MarkAchieved(ctx, owner.ID, goal.ID, time.Now())
	require.NoError(t, err, "MarkAchieved by the owner")
	assert.True(t, achieved.AchievedAt.Valid, "MarkAchieved did not stick: achieved_at still NULL")

	require.NoError(t, goals.Delete(ctx, owner.ID, goal.ID), "Delete by the owner")
}

// A goal with a side only counts the logs on that side; one without
// counts every log.
func TestGoalService_SideCountsItsLogsOnly(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	goals := NewGoalService(q)
	logs := NewPracticeLogService(q, pool)
	ctx := context.Background()

	owner := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("one-sided"))
	require.NoError(t, err, "create trick")
	left := dbgen.NullHandSide{HandSide: dbgen.HandSideLeft, Valid: true}
	right := dbgen.NullHandSide{HandSide: dbgen.HandSideRight, Valid: true}
	for _, l := range []struct {
		catches float64
		side    dbgen.NullHandSide
	}{{40, left}, {90, right}, {60, dbgen.NullHandSide{}}} {
		must.OK(logs.Create(ctx, owner.ID, CreateLogParams{
			ID: newTestUUID(t), TrickID: trick.ID, Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation,
			Attempts: 1, SumValue: &l.catches, MaxValue: &l.catches, MinValue: &l.catches,
			PerformedAt: time.Now(), Side: l.side,
		}))(t, "log")
	}

	var created []dbgen.Goal
	for _, side := range []dbgen.NullHandSide{left, right, {}} {
		goal := must.OK(goals.Create(ctx, owner.ID, CreateGoalParams{
			ID: newTestUUID(t), TrickID: trick.ID, Side: side,
			Target: &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Target: 100},
		}))(t, "create goal")
		created = append(created, goal)
	}
	views := must.OK(goals.WithProgress(ctx, owner.ID, created))(t, "WithProgress")
	for i, want := range []float64{40, 90, 90} {
		got := views[i].Current
		assert.NotNil(t, got, "goal %d (side %v): current = %v, want %v", i, created[i].Side, got, want)
		assert.InDelta(t, want, *got, 1e-9, "goal %d (side %v): current = %v, want %v", i, created[i].Side, got, want)
	}
}

func TestGoalService_CustomGoal(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	goals := NewGoalService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("custom-goal"))
	require.NoError(t, err, "create trick")

	text := "  PLZ Challenge 1663: juggle it in Grandvaux  "
	goal, err := goals.Create(ctx, owner.ID, CreateGoalParams{ID: newTestUUID(t), TrickID: trick.ID, Description: &text})
	require.NoError(t, err, "Create custom")
	assert.Equal(t, "PLZ Challenge 1663: juggle it in Grandvaux", goal.Description.String)
	assert.False(t, goal.Metric.Valid)
	assert.False(t, goal.Target.Valid)

	both := &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Target: 10}
	blank := " "
	for name, p := range map[string]CreateGoalParams{
		"neither":    {ID: newTestUUID(t), TrickID: trick.ID},
		"both":       {ID: newTestUUID(t), TrickID: trick.ID, Target: both, Description: &text},
		"blank text": {ID: newTestUUID(t), TrickID: trick.ID, Description: &blank},
	} {
		_, err := goals.Create(ctx, owner.ID, p)
		require.ErrorIs(t, err, ErrInvalidGoal, "Create %s = %v, want ErrInvalidGoal", name, err)
	}

	renamed := "PLZ Challenge 1663"
	updated, err := goals.Update(ctx, owner.ID, goal.ID, UpdateGoalParams{Description: &renamed})
	require.NoError(t, err)
	require.Equal(t, renamed, updated.Description.String, "Update custom = %+v, %v; want the new text", updated, err)
	_, err = goals.Update(ctx, owner.ID, goal.ID, UpdateGoalParams{Stat: dbgen.GoalStatBest, Target: 5})
	require.ErrorIs(t, err, ErrInvalidGoal)

	_, err = goals.MarkAchieved(ctx, owner.ID, goal.ID, time.Now().Add(time.Hour))
	require.ErrorIs(t, err, ErrInvalidGoal)
	lastWeek := time.Now().AddDate(0, 0, -7).Truncate(time.Second)
	ticked, err := goals.MarkAchieved(ctx, owner.ID, goal.ID, lastWeek)
	require.NoError(t, err)
	require.True(t, ticked.AchievedAt.Time.Equal(lastWeek), "MarkAchieved last week = %+v, %v; want achieved_at %v", ticked, err, lastWeek)
	assert.LessOrEqual(t, time.Since(ticked.UpdatedAt.Time), time.Minute)
	unticked, err := goals.UnmarkAchieved(ctx, owner.ID, goal.ID)
	require.NoError(t, err)
	require.False(t, unticked.AchievedAt.Valid, "UnmarkAchieved = %+v, %v; want achieved_at cleared", unticked, err)
}

// A stat goal becomes a milestone, and an edit that leaves the flag out
// keeps it, like a custom goal.
func TestGoalService_StatGoalMilestone(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	goals := NewGoalService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("cascade"))
	require.NoError(t, err, "create trick")
	target := GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Target: 100}
	goal, err := goals.Create(ctx, owner.ID, CreateGoalParams{ID: newTestUUID(t), TrickID: trick.ID, Target: &target})
	require.NoError(t, err, "Create")
	yes := true
	edit := UpdateGoalParams{Stat: target.Stat, Target: 200, Milestone: &yes}
	g, err := goals.Update(ctx, owner.ID, goal.ID, edit)
	require.NoError(t, err)
	require.True(t, g.Milestone, "Update to a milestone = %+v, %v; want a milestone", g, err)
	edit.Milestone, edit.Target = nil, 300
	g = must.OK(goals.Update(ctx, owner.ID, goal.ID, edit))(t)
	assert.True(t, g.Milestone, "edit without milestone = %+v, %v; want it kept", g, err)
}

// A user may have MaxOpenMilestones milestones not yet achieved; an
// achieved one frees its place, and an achieved goal can always become one.
func TestGoalService_MilestoneLimit(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	goals := NewGoalService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("milestones"))
	require.NoError(t, err, "create trick")
	yes, no := true, false
	newGoal := func(text string) dbgen.Goal {
		t.Helper()
		g := must.OK(goals.Create(ctx, owner.ID, CreateGoalParams{ID: newTestUUID(t), TrickID: trick.ID, Description: &text}))(t, "Create %q", text)
		return g
	}
	milestone := func(g dbgen.Goal, on *bool) (dbgen.Goal, error) {
		return goals.Update(ctx, owner.ID, g.ID, UpdateGoalParams{Description: &g.Description.String, Milestone: on})
	}

	var open []dbgen.Goal
	for i := range MaxOpenMilestones {
		g, err := milestone(newGoal(string(rune('a'+i))), &yes)
		require.NoError(t, err)
		require.True(t, g.Milestone, "milestone %d = %+v, %v; want a milestone", i, g, err)
		open = append(open, g)
	}
	extra := newGoal("one too many")
	_, err = milestone(extra, &yes)
	require.ErrorIs(t, err, ErrTooManyMilestones)
	// Editing a milestone without touching the flag keeps it, and making
	// one a milestone again is no new place.
	g, err := milestone(open[0], nil)
	require.NoError(t, err)
	assert.True(t, g.Milestone, "edit without milestone = %+v, %v; want it kept", g, err)
	must.OK(milestone(open[0], &yes))(t)

	achieved := newGoal("done already")
	must.OK(goals.MarkAchieved(ctx, owner.ID, achieved.ID, time.Now()))(t, "MarkAchieved")
	must.OK(milestone(achieved, &yes))(t)

	must.OK(goals.MarkAchieved(ctx, owner.ID, open[1].ID, time.Now()))(t, "MarkAchieved")
	must.OK(milestone(extra, &yes))(t)
	g = must.OK(milestone(open[2], &no))(t, "back to a plain goal = %+v", g)
	assert.False(t, g.Milestone, "back to a plain goal = %+v, %v", g, err)
}
