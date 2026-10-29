package service

import (
	"slices"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

// fiveBalls is constraints that keep only five-prop tricks.
func fiveBalls() *TrickConstraints {
	return &TrickConstraints{
		Props:      []int{5},
		Difficulty: []int{1, 10},
		Pattern:    PatternConstraints{Period: PeriodConstraint{Mode: "range", Range: []int{1, 12}, Parity: "any"}},
	}
}

func (f reviewFixture) siteswapTrick(siteswap string) pgtype.UUID {
	f.t.Helper()
	trick, err := f.tricks.Create(f.ctx, f.owner, newTestUUID(f.t), TrickFields{Siteswap: siteswap})
	if err != nil {
		f.t.Fatalf("create %s: %v", siteswap, err)
	}
	return trick.ID
}

func TestTrainingConstraints_FillReviewSlots(t *testing.T) {
	f := newReviewFixture(t)
	five := f.siteswapTrick("744")
	// f.trick has no prop count, and is the more overdue, so an
	// unconstrained fill would take it.
	f.due(f.trick, 5)
	f.due(five, 1)

	day := time.Now().Add(24 * time.Hour)
	plan, err := f.plans.Create(f.ctx, f.owner, newTestUUID(t), &day, nil, nil)
	if err != nil {
		t.Fatalf("Create plan: %v", err)
	}
	if _, err := f.sessions.SetConstraints(f.ctx, f.owner, plan.ID, fiveBalls()); err != nil {
		t.Fatalf("SetConstraints: %v", err)
	}
	for range 2 {
		if _, err := f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
			Kind: dbgen.PlanItemKindReviewSlot,
		}); err != nil {
			t.Fatalf("AddEntry review slot: %v", err)
		}
	}
	filled, err := f.reviews.FillReviewSlots(f.ctx, f.owner, plan.ID)
	if err != nil {
		t.Fatalf("FillReviewSlots: %v", err)
	}
	if len(filled) != 1 || filled[0].TrickID != five {
		t.Fatalf("filled %d slots (%v), want just the five-ball trick", len(filled), filled)
	}
}

func TestTrainingConstraints_Suggestions(t *testing.T) {
	f := newReviewFixture(t)
	five := f.siteswapTrick("744")
	three := f.siteswapTrick("531")
	f.due(five, 1)
	f.due(three, 2)

	stale, err := f.stats.LeastRecentlyPracticedConstrained(f.ctx, f.tricks, f.owner, 5, false, fiveBalls())
	if err != nil {
		t.Fatalf("LeastRecentlyPracticedConstrained: %v", err)
	}
	if len(stale) != 1 || stale[0].Trick.ID != five {
		t.Errorf("suggestions kept to five balls = %d tricks, want only 744", len(stale))
	}
	all, err := f.stats.LeastRecentlyPracticedConstrained(f.ctx, f.tricks, f.owner, 5, false, nil)
	if err != nil || len(all) != 3 {
		t.Errorf("unconstrained suggestions = %d, %v; want all 3", len(all), err)
	}

	due, err := f.reviews.DueConstrained(f.ctx, f.owner, time.Now(), 1, fiveBalls())
	if err != nil {
		t.Fatalf("DueConstrained: %v", err)
	}
	// 531 is the more overdue, so a limit of one finds 744 only if the
	// constraints apply before the limit.
	if len(due) != 1 || due[0].Trick.ID != five {
		t.Errorf("due kept to five balls = %v, want 744", due)
	}
}

func TestTrainingConstraints_SessionRoundTripAndClear(t *testing.T) {
	f := newReviewFixture(t)
	session := f.session()
	updated, err := f.sessions.SetConstraints(f.ctx, f.owner, session, fiveBalls())
	if err != nil {
		t.Fatalf("SetConstraints: %v", err)
	}
	got, err := ParseConstraints(updated.Constraints)
	if err != nil || got == nil || !slices.Equal(got.Props, []int{5}) {
		t.Fatalf("stored constraints = %+v, %v", got, err)
	}
	cleared, err := f.sessions.SetConstraints(f.ctx, f.owner, session, nil)
	if err != nil || cleared.Constraints != nil {
		t.Errorf("clearing left %s, %v", cleared.Constraints, err)
	}
	if _, err := f.sessions.SetConstraints(f.ctx, f.owner, session, &TrickConstraints{
		Props: []int{3}, Difficulty: []int{1, 10},
		Pattern: PatternConstraints{
			Period: PeriodConstraint{Mode: "range", Range: []int{1, 12}, Parity: "any"},
			Modes:  map[string]string{"color": "only"},
		},
	}); err == nil {
		t.Error("an unknown pattern field was stored")
	}
}

func TestTrainingConstraints_TemplateStampsThem(t *testing.T) {
	f := newTemplateFixture(t)
	template := f.create("low ceiling")
	if _, err := f.templates.SetConstraints(f.ctx, f.owner, template.ID, fiveBalls()); err != nil {
		t.Fatalf("SetConstraints: %v", err)
	}
	day := time.Now().Add(24 * time.Hour)
	plan, err := f.templates.Stamp(f.ctx, f.owner, template.ID, newTestUUID(t), &day)
	if err != nil {
		t.Fatalf("Stamp: %v", err)
	}
	got, err := ParseConstraints(plan.Constraints)
	if err != nil || got == nil || !slices.Equal(got.Props, []int{5}) {
		t.Errorf("stamped plan's constraints = %+v, %v", got, err)
	}
}

func TestTrainingConstraints_SavedRoutineKeepsThem(t *testing.T) {
	f := newTemplateFixture(t)
	day := time.Now().Add(24 * time.Hour)
	plan, err := f.plans.Create(f.ctx, f.owner, newTestUUID(t), &day, nil, nil)
	if err != nil {
		t.Fatalf("Create plan: %v", err)
	}
	if _, err := NewPracticeSessionService(f.templates.db, f.templates.q).SetConstraints(f.ctx, f.owner, plan.ID, fiveBalls()); err != nil {
		t.Fatalf("SetConstraints: %v", err)
	}
	template, err := f.templates.FromSession(f.ctx, f.owner, plan.ID, newTestUUID(t), TemplateFields{Name: "from plan"})
	if err != nil {
		t.Fatalf("FromSession: %v", err)
	}
	got, err := ParseConstraints(template.Constraints)
	if err != nil || got == nil || !slices.Equal(got.Props, []int{5}) {
		t.Errorf("routine saved from a constrained plan = %+v, %v", got, err)
	}
}
