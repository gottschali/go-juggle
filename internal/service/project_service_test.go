package service

import (
	"context"
	"errors"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

// The projects example against a real database: "5b superiority" holds
// a 100-catch goal on 753 and on 744; with 140 and 50 catches logged it
// is 50% complete in total and 75% relatively.
func TestProjectService_Completion(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	tricks := NewTrickService(q, pool)
	goals := NewGoalService(q)
	logs := NewPracticeLogService(q)
	projects := NewProjectService(q, pool)
	owner := createTestUser(t, q)

	goalFor := func(notation string, caught float64) dbgen.Goal {
		t.Helper()
		trick, _, err := tricks.ForSiteswap(ctx, owner.ID, notation)
		if err != nil {
			t.Fatalf("trick %s: %v", notation, err)
		}
		if _, err := logs.Create(ctx, owner.ID, CreateLogParams{
			ID: newTestUUID(t), TrickID: trick.ID, Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation,
			Attempts: 1, SumValue: &caught, MaxValue: &caught, MinValue: &caught, PerformedAt: time.Now(),
		}); err != nil {
			t.Fatalf("log %s: %v", notation, err)
		}
		goal, err := goals.Create(ctx, owner.ID, CreateGoalParams{
			ID: newTestUUID(t), TrickID: trick.ID, Metric: dbgen.MetricCatches,
			Stat: dbgen.GoalStatBest, Comparator: dbgen.ComparatorGte, Target: 100,
		})
		if err != nil {
			t.Fatalf("goal %s: %v", notation, err)
		}
		return goal
	}
	g753 := goalFor("753", 140)
	g744 := goalFor("744", 50)

	if _, err := projects.Create(ctx, owner.ID, newTestUUID(t), "empty", nil, nil); !errors.Is(err, ErrProjectNeedsGoal) {
		t.Fatalf("project without goals: err = %v, want ErrProjectNeedsGoal", err)
	}
	project, err := projects.Create(ctx, owner.ID, newTestUUID(t), "5b superiority", nil, []pgtype.UUID{g753.ID, g744.ID})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	view, err := projects.Get(ctx, owner.ID, project.ID)
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	c := view.Completion
	if c.Goals != 2 || c.Achieved != 1 || c.Total != 0.5 || c.Relative != 0.75 || c.Completed() {
		t.Errorf("completion = %+v, want 1 of 2 achieved, total 0.5, relative 0.75", c)
	}

	// The last goal can't be removed; a goal already out is a no-op.
	if err := projects.RemoveGoal(ctx, owner.ID, project.ID, g744.ID); err != nil {
		t.Fatalf("RemoveGoal: %v", err)
	}
	if err := projects.RemoveGoal(ctx, owner.ID, project.ID, g753.ID); !errors.Is(err, ErrProjectNeedsGoal) {
		t.Errorf("removing the last goal: err = %v, want ErrProjectNeedsGoal", err)
	}
	if view, _ := projects.Get(ctx, owner.ID, project.ID); !view.Completion.Completed() {
		t.Errorf("with only the achieved goal left, the project should be completed: %+v", view.Completion)
	}
	if err := projects.AddGoal(ctx, owner.ID, project.ID, g744.ID); err != nil {
		t.Fatalf("AddGoal: %v", err)
	}
	list, err := projects.List(ctx, owner.ID)
	if err != nil || len(list) != 1 || len(list[0].Goals) != 2 {
		t.Fatalf("List = %+v, %v; want the project with both goals", list, err)
	}

	// Projects and their goals are private.
	other := createTestUser(t, q)
	if _, err := projects.Get(ctx, other.ID, project.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("Get by another user: err = %v, want ErrNotFound", err)
	}
	theirs, err := projects.Create(ctx, other.ID, newTestUUID(t), "theirs", nil, []pgtype.UUID{g753.ID})
	if !errors.Is(err, ErrForbidden) {
		t.Errorf("project with someone else's goal = %v, %v; want ErrForbidden", theirs, err)
	}
	if err := projects.Delete(ctx, owner.ID, project.ID); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if list, _ := projects.List(ctx, owner.ID); len(list) != 0 {
		t.Errorf("deleted project still listed")
	}
}
