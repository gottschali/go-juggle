package service

import (
	"context"
	"errors"
	"testing"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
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
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	list, err := lists.Create(ctx, owner.ID, newTestUUID(t), ListFields{Name: "100 each", Visibility: dbgen.ListVisibilityPrivate})
	if err != nil {
		t.Fatalf("create list: %v", err)
	}

	params := GoalBatchParams{
		Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Comparator: dbgen.ComparatorGte,
		ListID: list.ID,
		Items: []GoalBatchItem{
			{ID: newTestUUID(t), TrickID: cascade.ID, Target: 100},
			{ID: newTestUUID(t), Siteswap: "441", Target: 100},
		},
	}
	goals, err := batches.Set(ctx, owner.ID, params)
	if err != nil {
		t.Fatalf("Set: %v", err)
	}
	if len(goals) != 2 || goals[0].TrickID != cascade.ID {
		t.Fatalf("goals = %+v, want two, the first on the cascade", goals)
	}
	if _, err := tricks.FindForSiteswap(ctx, owner.ID, "441"); err != nil {
		t.Errorf("the siteswap item should have created a trick for 441: %v", err)
	}
	view, err := lists.GetReadable(ctx, owner.ID, list.ID)
	if err != nil || len(view.Goals) != 2 {
		t.Fatalf("list = %+v, %v; want both goals", view.Goals, err)
	}
	if entries, err := lists.Entries(ctx, owner.ID, list.ID); err != nil || len(entries) != 2 {
		t.Fatalf("list entries = %+v, %v; want the goals' tricks on the list", entries, err)
	}

	// Setting the same goals again reuses them.
	params.Items[0].ID, params.Items[1].ID = newTestUUID(t), newTestUUID(t)
	again, err := batches.Set(ctx, owner.ID, params)
	if err != nil {
		t.Fatalf("Set again: %v", err)
	}
	if again[0].ID != goals[0].ID || again[1].ID != goals[1].ID {
		t.Errorf("setting equal goals again created new ones")
	}
	if all, _ := NewGoalService(q).ListByUser(ctx, owner.ID); len(all) != 2 {
		t.Errorf("user has %d goals, want 2", len(all))
	}

	// Someone else's list, or an item without a trick, sets nothing.
	other := createTestUser(t, q)
	if _, err := batches.Set(ctx, other.ID, GoalBatchParams{
		Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Comparator: dbgen.ComparatorGte,
		ListID: list.ID, Items: []GoalBatchItem{{ID: newTestUUID(t), Siteswap: "3", Target: 1}},
	}); !errors.Is(err, ErrNotFound) {
		t.Errorf("someone else's list: err = %v, want ErrNotFound", err)
	}
	if _, err := batches.Set(ctx, owner.ID, GoalBatchParams{
		Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Comparator: dbgen.ComparatorGte,
		Items: []GoalBatchItem{{ID: newTestUUID(t), Target: 1}, {ID: newTestUUID(t), Siteswap: "531", Target: 1}},
	}); !errors.Is(err, ErrInvalidBatch) {
		t.Errorf("item without a trick: err = %v, want ErrInvalidBatch", err)
	}
	if _, err := tricks.FindForSiteswap(ctx, owner.ID, "531"); !errors.Is(err, ErrNotFound) {
		t.Errorf("a failed batch should leave nothing behind: %v", err)
	}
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
	if err != nil {
		t.Fatalf("create list: %v", err)
	}
	old, err := batches.Set(ctx, owner.ID, GoalBatchParams{
		Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Comparator: dbgen.ComparatorGte, ListID: list.ID,
		Items: []GoalBatchItem{{ID: newTestUUID(t), Siteswap: "1663", Target: 8}},
	})
	if err != nil {
		t.Fatalf("Set catches: %v", err)
	}

	params := GoalBatchParams{
		ListID:           list.ID,
		ReplaceListGoals: true,
		Items: []GoalBatchItem{
			{ID: newTestUUID(t), Siteswap: "1663", Description: "PLZ Challenge 1663"},
			{ID: newTestUUID(t), Siteswap: "6631", Description: "PLZ Challenge 6631"},
		},
	}
	goals, err := batches.Set(ctx, owner.ID, params)
	if err != nil {
		t.Fatalf("Set custom: %v", err)
	}
	if len(goals) != 2 || goals[0].TrickID != old[0].TrickID || goals[1].TrickID != old[0].TrickID {
		t.Fatalf("custom goals = %+v, want both on the trick the catches goal is on", goals)
	}
	if goals[0].Metric.Valid || goals[0].Description.String != "PLZ Challenge 1663" {
		t.Errorf("goal = %+v, want a custom goal with its text", goals[0])
	}
	if same, _ := tricks.SamePattern(ctx, owner.ID, "1663"); len(same) != 1 {
		t.Errorf("tricks for 1663's pattern = %d, want 1", len(same))
	}
	view, err := lists.GetReadable(ctx, owner.ID, list.ID)
	if err != nil || len(view.Goals) != 2 {
		t.Fatalf("list goals = %+v, %v; want just the two custom goals", view.Goals, err)
	}
	if all, _ := NewGoalService(q).ListByUser(ctx, owner.ID); len(all) != 3 {
		t.Errorf("user has %d goals, want 3: the replaced one stays on its trick", len(all))
	}

	// Again: the equal custom goals are reused.
	params.Items[0].ID, params.Items[1].ID = newTestUUID(t), newTestUUID(t)
	again, err := batches.Set(ctx, owner.ID, params)
	if err != nil || again[0].ID != goals[0].ID || again[1].ID != goals[1].ID {
		t.Errorf("setting the custom goals again = %v; want the same goals", err)
	}

	if _, err := batches.Set(ctx, owner.ID, GoalBatchParams{
		Items: []GoalBatchItem{{ID: newTestUUID(t), Siteswap: "3"}},
	}); !errors.Is(err, ErrInvalidGoal) {
		t.Errorf("custom goal without text: err = %v, want ErrInvalidGoal", err)
	}
	if _, err := batches.Set(ctx, owner.ID, GoalBatchParams{
		ReplaceListGoals: true, Items: []GoalBatchItem{{ID: newTestUUID(t), Siteswap: "3", Description: "x"}},
	}); !errors.Is(err, ErrInvalidBatch) {
		t.Errorf("replacing without a list: err = %v, want ErrInvalidBatch", err)
	}
}
