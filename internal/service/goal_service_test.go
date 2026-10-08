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

// A goal with a side only counts the logs on that side; one without
// counts every log.
func TestGoalService_SideCountsItsLogsOnly(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	goals := NewGoalService(q)
	logs := NewPracticeLogService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named(uniqueName(t, "one-sided")))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	left := dbgen.NullHandSide{HandSide: dbgen.HandSideLeft, Valid: true}
	right := dbgen.NullHandSide{HandSide: dbgen.HandSideRight, Valid: true}
	for _, l := range []struct {
		catches float64
		side    dbgen.NullHandSide
	}{{40, left}, {90, right}, {60, dbgen.NullHandSide{}}} {
		if _, err := logs.Create(ctx, owner.ID, CreateLogParams{
			ID: newTestUUID(t), TrickID: trick.ID, Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation,
			Attempts: 1, SumValue: &l.catches, MaxValue: &l.catches, MinValue: &l.catches,
			PerformedAt: time.Now(), Side: l.side,
		}); err != nil {
			t.Fatalf("log: %v", err)
		}
	}

	var created []dbgen.Goal
	for _, side := range []dbgen.NullHandSide{left, right, {}} {
		goal, err := goals.Create(ctx, owner.ID, CreateGoalParams{
			ID: newTestUUID(t), TrickID: trick.ID, Metric: dbgen.MetricCatches,
			Stat: dbgen.GoalStatBest, Comparator: dbgen.ComparatorGte, Target: 100, Side: side,
		})
		if err != nil {
			t.Fatalf("create goal: %v", err)
		}
		created = append(created, goal)
	}
	views, err := goals.WithProgress(ctx, owner.ID, created)
	if err != nil {
		t.Fatalf("WithProgress: %v", err)
	}
	for i, want := range []float64{40, 90, 90} {
		if got := views[i].Current; got == nil || *got != want {
			t.Errorf("goal %d (side %v): current = %v, want %v", i, created[i].Side, got, want)
		}
	}
}
