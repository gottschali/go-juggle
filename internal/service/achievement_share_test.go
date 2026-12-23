package service

import (
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestAchievementShareFromPractice(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := t.Context()
	owner, visitor := createTestUser(t, q), createTestUser(t, q)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q, pool)
	goals := NewGoalService(q)
	shares := NewAchievementShares(q, tricks, goals)
	trick := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), named("Private trick")))(t)
	goal := must.OK(goals.Create(ctx, owner.ID, CreateGoalParams{
		ID: newTestUUID(t), TrickID: trick.ID,
		Target: &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Target: 30},
	}))(t)
	must.OK(goals.Update(ctx, owner.ID, goal.ID, UpdateGoalParams{Stat: dbgen.GoalStatBest, Target: 30, Milestone: new(true)}))(t)
	now := time.Now()
	recordRun := func(at time.Time, catches float64) dbgen.PracticeLog {
		t.Helper()
		return must.OK(logs.Create(ctx, owner.ID, CreateLogParams{
			ID: newTestUUID(t), TrickID: trick.ID, PerformedAt: at,
			Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation, Attempts: 1,
			SumValue: &catches, MaxValue: &catches,
		}))(t)
	}
	recordRun(now.Add(-time.Minute), 20)
	winning := recordRun(now, 40)
	events := must.OK(shares.ForLog(ctx, owner.ID, winning.ID))(t)
	require.Len(t, events, 2)
	assert.Equal(t, "milestone", events[0].Kind)
	journey := events[0].Journey
	require.NotNil(t, journey)
	require.NotNil(t, journey.MilestoneSetAt)
	assert.False(t, journey.MilestoneSetAt.Before(journey.GoalAddedAt))
	require.NotNil(t, journey.Before)
	assert.InDelta(t, 20, *journey.Before, 1e-6)
	assert.EqualValues(t, 1, journey.Attempts)
	require.Len(t, journey.Checkpoints, 1)
	assert.InDelta(t, 40, journey.Checkpoints[0].Value, 1e-6)
	assert.Equal(t, "record", events[1].Kind)
	require.NotNil(t, events[1].Previous)
	assert.InDelta(t, 20, *events[1].Previous, 1e-6)

	_, err := shares.Create(ctx, visitor.ID, winning.ID, "catches")
	require.ErrorIs(t, err, ErrForbidden)
	record := must.OK(shares.Create(ctx, owner.ID, winning.ID, "catches"))(t)
	goalShare := must.OK(shares.Create(ctx, owner.ID, goal.ID, "goal"))(t)
	assert.NotEqual(t, record.Token, goalShare.Token)
	assert.NotContains(t, string(goalShare.Content), "checkpoints")
	// A goal not reached yet links to its progress as it stands when opened.
	far := must.OK(goals.Create(ctx, owner.ID, CreateGoalParams{
		ID: newTestUUID(t), TrickID: trick.ID,
		Target: &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Target: 100},
	}))(t)
	progressShare := must.OK(shares.Create(ctx, owner.ID, far.ID, "goal"))(t)
	readProgress := func() AchievementContent {
		t.Helper()
		_, content, _, err := shares.Get(ctx, progressShare.Token)
		require.NoError(t, err)
		return content
	}
	progress := readProgress()
	assert.Equal(t, "progress", progress.Kind)
	require.NotNil(t, progress.Value)
	assert.InDelta(t, 40, *progress.Value, 1e-6)
	require.NotNil(t, progress.Target)
	assert.InDelta(t, 100, *progress.Target, 1e-6)
	recordRun(now.Add(time.Minute), 60)
	progress = readProgress()
	require.NotNil(t, progress.Value)
	assert.InDelta(t, 60, *progress.Value, 1e-6)
	recordRun(now.Add(2*time.Minute), 120)
	assert.Equal(t, "goal", readProgress().Kind)
	require.NoError(t, goals.Delete(ctx, owner.ID, far.ID))
	_, _, _, err = shares.Get(ctx, progressShare.Token)
	require.ErrorIs(t, err, ErrNotFound)
	must.OK(goals.MarkAchieved(ctx, owner.ID, goal.ID, now))(t)
	manual := must.OK(shares.ForGoal(ctx, owner.ID, goal.ID))(t)
	require.NotNil(t, manual.Journey)
	assert.WithinDuration(t, now, manual.Journey.ReachedAt, time.Second)
	_, content, linkedTrick, err := shares.Get(ctx, record.Token)
	require.NoError(t, err)
	assert.Equal(t, "Private trick", content.Trick)
	assert.False(t, linkedTrick.Valid)

	lists := NewListService(q, pool)
	list := must.OK(lists.Create(ctx, owner.ID, newTestUUID(t), ListFields{Name: "Published", Visibility: dbgen.ListVisibilityPublic}))(t)
	require.NoError(t, lists.AddTrick(ctx, owner.ID, list.ID, trick.ID))
	_, _, linkedTrick, err = shares.Get(ctx, record.Token)
	require.NoError(t, err)
	assert.Equal(t, trick.ID, linkedTrick)

	require.ErrorIs(t, shares.Revoke(ctx, visitor.ID, record.Token), ErrNotFound)
	require.NoError(t, shares.Revoke(ctx, owner.ID, record.Token))
	_, _, _, err = shares.Get(ctx, record.Token)
	assert.ErrorIs(t, err, ErrNotFound)
}
