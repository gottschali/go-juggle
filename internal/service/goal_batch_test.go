package service

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"
)

func TestGoalBatchService_Set(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	owner := createTestUser(t, q)
	tricks := NewTrickService(q, pool)
	lists := NewListService(q, pool)
	batches := NewGoalBatchService(q, pool)

	cascade, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "3"})
	require.NoError(t, err, "create trick")
	list, err := lists.Create(ctx, owner.ID, newTestUUID(t), ListFields{Name: "100 each", Visibility: dbgen.ListVisibilityPrivate})
	require.NoError(t, err, "create list")

	params := GoalBatchParams{
		Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest,
		ListID: list.ID,
		Items: []GoalBatchItem{
			{ID: newTestUUID(t), TrickID: cascade.ID, Target: 100},
			{ID: newTestUUID(t), Siteswap: "441", Target: 100},
		},
	}
	goals, err := batches.Set(ctx, owner.ID, params)
	require.NoError(t, err, "Set")
	require.Len(t, goals, 2)
	require.Equal(t, cascade.ID, goals[0].TrickID)
	must.OK(tricks.FindForSiteswap(ctx, owner.ID, "441"))(t, "the siteswap item should have created a trick for 441")
	view, err := lists.GetReadable(ctx, owner.ID, list.ID)
	require.NoError(t, err)
	require.Len(t, view.Goals, 2, "list = %+v, %v; want both goals", view.Goals, err)
	entries, err := lists.Entries(ctx, owner.ID, list.ID)
	require.NoError(t, err)
	require.Len(t, entries, 2, "list entries = %+v, %v; want the goals' tricks on the list", entries, err)

	// Setting the same goals again reuses them.
	params.Items[0].ID, params.Items[1].ID = newTestUUID(t), newTestUUID(t)
	again, err := batches.Set(ctx, owner.ID, params)
	require.NoError(t, err, "Set again")
	assert.Equal(t, goals[0].ID, again[0].ID, "setting equal goals again created new ones")
	assert.Equal(t, goals[1].ID, again[1].ID, "setting equal goals again created new ones")
	all, _ := NewGoalService(q).ListByUser(ctx, owner.ID)
	assert.Len(t, all, 2)

	// Someone else's list, or an item without a trick, sets nothing.
	other := createTestUser(t, q)
	_, err = batches.Set(ctx, other.ID, GoalBatchParams{
		Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest,
		ListID: list.ID, Items: []GoalBatchItem{{ID: newTestUUID(t), Siteswap: "3", Target: 1}},
	})
	require.ErrorIs(t, err, ErrNotFound)
	_, err = batches.Set(ctx, owner.ID, GoalBatchParams{
		Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest,
		Items: []GoalBatchItem{{ID: newTestUUID(t), Target: 1}, {ID: newTestUUID(t), Siteswap: "531", Target: 1}},
	})
	require.ErrorIs(t, err, ErrInvalidBatch)
	_, err = tricks.FindForSiteswap(ctx, owner.ID, "531")
	require.ErrorIs(t, err, ErrNotFound)
	_ = pgtype.UUID{}
}

// The PLZ Challenge's goals: custom ones, two rotations on one trick, and
// they replace the list's earlier catches goals.
func TestGoalBatchService_SetCustom(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	owner := createTestUser(t, q)
	tricks := NewTrickService(q, pool)
	lists := NewListService(q, pool)
	batches := NewGoalBatchService(q, pool)

	list, err := lists.Create(ctx, owner.ID, newTestUUID(t), ListFields{Name: "PLZ Challenge", Visibility: dbgen.ListVisibilityPrivate})
	require.NoError(t, err, "create list")
	old, err := batches.Set(ctx, owner.ID, GoalBatchParams{
		Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, ListID: list.ID,
		Items: []GoalBatchItem{{ID: newTestUUID(t), Siteswap: "1663", Target: 8}},
	})
	require.NoError(t, err, "Set catches")

	params := GoalBatchParams{
		ListID:           list.ID,
		ReplaceListGoals: true,
		Items: []GoalBatchItem{
			{ID: newTestUUID(t), Siteswap: "1663", Description: "PLZ Challenge 1663"},
			{ID: newTestUUID(t), Siteswap: "6631", Description: "PLZ Challenge 6631"},
		},
	}
	goals, err := batches.Set(ctx, owner.ID, params)
	require.NoError(t, err, "Set custom")
	require.Len(t, goals, 2)
	require.Equal(t, old[0].TrickID, goals[0].TrickID)
	require.Equal(t, old[0].TrickID, goals[1].TrickID)
	assert.False(t, goals[0].Metric.Valid)
	assert.Equal(t, "PLZ Challenge 1663", goals[0].Description.String)
	same, _ := tricks.SamePattern(ctx, owner.ID, "1663")
	assert.Len(t, same, 1)
	view, err := lists.GetReadable(ctx, owner.ID, list.ID)
	require.NoError(t, err)
	require.Len(t, view.Goals, 2, "list goals = %+v, %v; want just the two custom goals", view.Goals, err)
	all, _ := NewGoalService(q).ListByUser(ctx, owner.ID)
	assert.Len(t, all, 3)

	// Again: the equal custom goals are reused.
	params.Items[0].ID, params.Items[1].ID = newTestUUID(t), newTestUUID(t)
	again, err := batches.Set(ctx, owner.ID, params)
	require.NoError(t, err)
	assert.Equal(t, goals[0].ID, again[0].ID, "setting the custom goals again = %v; want the same goals", err)
	assert.Equal(t, goals[1].ID, again[1].ID, "setting the custom goals again = %v; want the same goals", err)

	_, err = batches.Set(ctx, owner.ID, GoalBatchParams{
		Items: []GoalBatchItem{{ID: newTestUUID(t), Siteswap: "3"}},
	})
	require.ErrorIs(t, err, ErrInvalidGoal)
	_, err = batches.Set(ctx, owner.ID, GoalBatchParams{
		ReplaceListGoals: true, Items: []GoalBatchItem{{ID: newTestUUID(t), Siteswap: "3", Description: "x"}},
	})
	require.ErrorIs(t, err, ErrInvalidBatch)
}
