package service

import (
	"context"
	"errors"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

func TestGoalService_OwnershipEnforced(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	goals := NewGoalService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	other := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named(uniqueName(t, "goal-target")))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}

	goal, err := goals.Create(ctx, owner.ID, CreateGoalParams{
		ID:         newTestUUID(t),
		TrickID:    trick.ID,
		Metric:     dbgen.MetricCatches,
		Stat:       dbgen.GoalStatBest,
		Comparator: dbgen.ComparatorGte,
		Target:     100,
	})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	if _, err := goals.Update(ctx, other.ID, goal.ID, UpdateGoalParams{
		Stat: dbgen.GoalStatBest, Comparator: dbgen.ComparatorGte, Target: 200,
	}); !errors.Is(err, ErrForbidden) {
		t.Errorf("Update by a non-owner = %v, want ErrForbidden", err)
	}
	if err := goals.Delete(ctx, other.ID, goal.ID); !errors.Is(err, ErrForbidden) {
		t.Errorf("Delete by a non-owner = %v, want ErrForbidden", err)
	}

	achieved, err := goals.MarkAchieved(ctx, owner.ID, goal.ID, time.Now())
	if err != nil {
		t.Fatalf("MarkAchieved by the owner: %v", err)
	}
	if !achieved.AchievedAt.Valid {
		t.Error("MarkAchieved did not stick: achieved_at still NULL")
	}

	if err := goals.Delete(ctx, owner.ID, goal.ID); err != nil {
		t.Fatalf("Delete by the owner: %v", err)
	}
}
