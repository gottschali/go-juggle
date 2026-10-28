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
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("goal-target"))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}

	goal, err := goals.Create(ctx, owner.ID, CreateGoalParams{
		ID:      newTestUUID(t),
		TrickID: trick.ID,
		Target:  &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Comparator: dbgen.ComparatorGte, Target: 100},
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
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("one-sided"))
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
			ID: newTestUUID(t), TrickID: trick.ID, Side: side,
			Target: &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Comparator: dbgen.ComparatorGte, Target: 100},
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

func TestGoalService_CustomGoal(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	goals := NewGoalService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("custom-goal"))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}

	text := "  PLZ Challenge 1663: juggle it in Grandvaux  "
	goal, err := goals.Create(ctx, owner.ID, CreateGoalParams{ID: newTestUUID(t), TrickID: trick.ID, Description: &text})
	if err != nil {
		t.Fatalf("Create custom: %v", err)
	}
	if goal.Description.String != "PLZ Challenge 1663: juggle it in Grandvaux" || goal.Metric.Valid || goal.Target.Valid {
		t.Errorf("custom goal = %+v, want trimmed text and no stat target", goal)
	}

	both := &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Comparator: dbgen.ComparatorGte, Target: 10}
	blank := " "
	for name, p := range map[string]CreateGoalParams{
		"neither":    {ID: newTestUUID(t), TrickID: trick.ID},
		"both":       {ID: newTestUUID(t), TrickID: trick.ID, Target: both, Description: &text},
		"blank text": {ID: newTestUUID(t), TrickID: trick.ID, Description: &blank},
	} {
		if _, err := goals.Create(ctx, owner.ID, p); !errors.Is(err, ErrInvalidGoal) {
			t.Errorf("Create %s = %v, want ErrInvalidGoal", name, err)
		}
	}

	renamed := "PLZ Challenge 1663"
	updated, err := goals.Update(ctx, owner.ID, goal.ID, UpdateGoalParams{Description: &renamed})
	if err != nil || updated.Description.String != renamed {
		t.Fatalf("Update custom = %+v, %v; want the new text", updated, err)
	}
	if _, err := goals.Update(ctx, owner.ID, goal.ID, UpdateGoalParams{Stat: dbgen.GoalStatBest, Comparator: dbgen.ComparatorGte, Target: 5}); !errors.Is(err, ErrInvalidGoal) {
		t.Errorf("Update custom goal without text = %v, want ErrInvalidGoal", err)
	}

	if _, err := goals.MarkAchieved(ctx, owner.ID, goal.ID, time.Now().Add(time.Hour)); !errors.Is(err, ErrInvalidGoal) {
		t.Errorf("MarkAchieved in an hour = %v, want ErrInvalidGoal", err)
	}
	lastWeek := time.Now().AddDate(0, 0, -7).Truncate(time.Second)
	ticked, err := goals.MarkAchieved(ctx, owner.ID, goal.ID, lastWeek)
	if err != nil || !ticked.AchievedAt.Time.Equal(lastWeek) {
		t.Fatalf("MarkAchieved last week = %+v, %v; want achieved_at %v", ticked, err, lastWeek)
	}
	if time.Since(ticked.UpdatedAt.Time) > time.Minute {
		t.Errorf("updated_at = %v, want now, not the achievement's date", ticked.UpdatedAt.Time)
	}
	unticked, err := goals.UnmarkAchieved(ctx, owner.ID, goal.ID)
	if err != nil || unticked.AchievedAt.Valid {
		t.Fatalf("UnmarkAchieved = %+v, %v; want achieved_at cleared", unticked, err)
	}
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
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	target := GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Comparator: dbgen.ComparatorGte, Target: 100}
	goal, err := goals.Create(ctx, owner.ID, CreateGoalParams{ID: newTestUUID(t), TrickID: trick.ID, Target: &target})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	yes := true
	edit := UpdateGoalParams{Stat: target.Stat, Comparator: target.Comparator, Target: 200, Milestone: &yes}
	if g, err := goals.Update(ctx, owner.ID, goal.ID, edit); err != nil || !g.Milestone {
		t.Fatalf("Update to a milestone = %+v, %v; want a milestone", g, err)
	}
	edit.Milestone, edit.Target = nil, 300
	if g, err := goals.Update(ctx, owner.ID, goal.ID, edit); err != nil || !g.Milestone {
		t.Errorf("edit without milestone = %+v, %v; want it kept", g, err)
	}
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
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	yes, no := true, false
	newGoal := func(text string) dbgen.Goal {
		t.Helper()
		g, err := goals.Create(ctx, owner.ID, CreateGoalParams{ID: newTestUUID(t), TrickID: trick.ID, Description: &text})
		if err != nil {
			t.Fatalf("Create %q: %v", text, err)
		}
		return g
	}
	milestone := func(g dbgen.Goal, on *bool) (dbgen.Goal, error) {
		return goals.Update(ctx, owner.ID, g.ID, UpdateGoalParams{Description: &g.Description.String, Milestone: on})
	}

	var open []dbgen.Goal
	for i := range MaxOpenMilestones {
		g, err := milestone(newGoal(string(rune('a'+i))), &yes)
		if err != nil || !g.Milestone {
			t.Fatalf("milestone %d = %+v, %v; want a milestone", i, g, err)
		}
		open = append(open, g)
	}
	extra := newGoal("one too many")
	if _, err := milestone(extra, &yes); !errors.Is(err, ErrTooManyMilestones) {
		t.Fatalf("a sixth open milestone = %v, want ErrTooManyMilestones", err)
	}
	// Editing a milestone without touching the flag keeps it, and making
	// one a milestone again is no new place.
	if g, err := milestone(open[0], nil); err != nil || !g.Milestone {
		t.Errorf("edit without milestone = %+v, %v; want it kept", g, err)
	}
	if _, err := milestone(open[0], &yes); err != nil {
		t.Errorf("an existing milestone again = %v, want no error", err)
	}

	achieved := newGoal("done already")
	if _, err := goals.MarkAchieved(ctx, owner.ID, achieved.ID, time.Now()); err != nil {
		t.Fatalf("MarkAchieved: %v", err)
	}
	if _, err := milestone(achieved, &yes); err != nil {
		t.Errorf("an achieved goal as a milestone = %v, want no error", err)
	}

	if _, err := goals.MarkAchieved(ctx, owner.ID, open[1].ID, time.Now()); err != nil {
		t.Fatalf("MarkAchieved: %v", err)
	}
	if _, err := milestone(extra, &yes); err != nil {
		t.Fatalf("a milestone once one was achieved = %v, want no error", err)
	}
	if g, err := milestone(open[2], &no); err != nil || g.Milestone {
		t.Errorf("back to a plain goal = %+v, %v", g, err)
	}
}
