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
	projects := NewProjectService(q, pool)
	batches := NewGoalBatchService(q, pool)

	cascade, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "3"})
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	project, err := projects.Create(ctx, owner.ID, newTestUUID(t), "100 each", nil, nil)
	if err != nil {
		t.Fatalf("create project: %v", err)
	}

	params := GoalBatchParams{
		Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Comparator: dbgen.ComparatorGte,
		ProjectID: project.ID,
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
	view, err := projects.Get(ctx, owner.ID, project.ID)
	if err != nil || len(view.Goals) != 2 {
		t.Fatalf("project = %+v, %v; want both goals", view.Goals, err)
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

	// Someone else's project, or an item without a trick, sets nothing.
	other := createTestUser(t, q)
	if _, err := batches.Set(ctx, other.ID, GoalBatchParams{
		Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Comparator: dbgen.ComparatorGte,
		ProjectID: project.ID, Items: []GoalBatchItem{{ID: newTestUUID(t), Siteswap: "3", Target: 1}},
	}); !errors.Is(err, ErrNotFound) {
		t.Errorf("someone else's project: err = %v, want ErrNotFound", err)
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
