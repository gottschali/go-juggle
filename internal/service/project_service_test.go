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
			ID: newTestUUID(t), TrickID: trick.ID,
			Target: &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Comparator: dbgen.ComparatorGte, Target: 100},
		})
		if err != nil {
			t.Fatalf("goal %s: %v", notation, err)
		}
		return goal
	}
	g753 := goalFor("753", 140)
	g744 := goalFor("744", 50)

	empty, err := projects.Create(ctx, owner.ID, newTestUUID(t), "empty", nil, nil)
	if err != nil {
		t.Fatalf("project without goals: %v", err)
	}
	if view, err := projects.Get(ctx, owner.ID, empty.ID); err != nil || view.Completion.Goals != 0 || view.Completion.Completed() {
		t.Errorf("empty project = %+v, %v; want no goals and not completed", view.Completion, err)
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

	// A goal already out is a no-op; the last goal can go too.
	if err := projects.RemoveGoal(ctx, owner.ID, project.ID, g744.ID); err != nil {
		t.Fatalf("RemoveGoal: %v", err)
	}
	if err := projects.RemoveGoal(ctx, owner.ID, project.ID, g744.ID); err != nil {
		t.Fatalf("RemoveGoal of a goal not in the project: %v", err)
	}
	if view, _ := projects.Get(ctx, owner.ID, project.ID); !view.Completion.Completed() {
		t.Errorf("with only the achieved goal left, the project should be completed: %+v", view.Completion)
	}
	if err := projects.RemoveGoal(ctx, owner.ID, project.ID, g753.ID); err != nil {
		t.Errorf("removing the last goal: %v", err)
	}
	if err := projects.AddGoal(ctx, owner.ID, project.ID, g753.ID); err != nil {
		t.Fatalf("AddGoal: %v", err)
	}
	if err := projects.AddGoal(ctx, owner.ID, project.ID, g744.ID); err != nil {
		t.Fatalf("AddGoal: %v", err)
	}
	list, err := projects.List(ctx, owner.ID)
	if err != nil || len(list) != 2 || len(list[0].Goals) != 2 || len(list[1].Goals) != 0 {
		t.Fatalf("List = %+v, %v; want the project with both goals, then the empty one", list, err)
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
	if list, _ := projects.List(ctx, owner.ID); len(list) != 1 || list[0].ID != empty.ID {
		t.Errorf("deleted project still listed")
	}
}

func TestProjectService_SharedProjectsAreReadableByLink(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	owner := createTestUser(t, q)
	other := createTestUser(t, q)
	projects := NewProjectService(q, pool)

	project, err := projects.Create(ctx, owner.ID, newTestUUID(t), "secret", nil, nil)
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	if project.Visibility != dbgen.ProjectVisibilityPrivate {
		t.Errorf("new project visibility = %s, want private", project.Visibility)
	}
	for _, viewer := range []pgtype.UUID{other.ID, {}} {
		if _, err := projects.GetReadable(ctx, viewer, project.ID); !errors.Is(err, ErrNotFound) {
			t.Errorf("private project read by %v: err = %v, want ErrNotFound", viewer, err)
		}
	}

	shared := dbgen.ProjectVisibilityShared
	if _, err := projects.Update(ctx, owner.ID, project.ID, ProjectPatch{Visibility: &shared}); err != nil {
		t.Fatalf("Update: %v", err)
	}
	for _, viewer := range []pgtype.UUID{owner.ID, other.ID, {}} {
		view, err := projects.GetReadable(ctx, viewer, project.ID)
		if err != nil || view.ID != project.ID {
			t.Errorf("shared project read by %v = %+v, %v", viewer, view.Project, err)
		}
	}
	// Reading isn't writing.
	name := "mine now"
	if _, err := projects.Update(ctx, other.ID, project.ID, ProjectPatch{Name: &name}); !errors.Is(err, ErrNotFound) {
		t.Errorf("someone else renaming a shared project: err = %v, want ErrNotFound", err)
	}
}

func TestCheckIcon(t *testing.T) {
	for _, icon := range []string{"🎯", "A", "👨‍👩‍👧", "🇨🇭", "❤️", "★"} {
		if err := checkIcon(icon); err != nil {
			t.Errorf("checkIcon(%q) = %v, want ok", icon, err)
		}
	}
	for _, icon := range []string{"", " ", "ab", "🎯🎯", "a "} {
		if err := checkIcon(icon); !errors.Is(err, ErrInvalidIcon) {
			t.Errorf("checkIcon(%q) = %v, want ErrInvalidIcon", icon, err)
		}
	}
}
