package service

import (
	"context"
	"errors"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

// templateFixture is a user with a trick and the services a template
// needs: the templates themselves, plans to stamp them into, and lists
// to seed them from.
type templateFixture struct {
	templates *TemplateService
	plans     *PlanService
	lists     *ListService
	tricks    *TrickService
	owner     pgtype.UUID
	trick     pgtype.UUID
	ctx       context.Context
	t         *testing.T
}

func newTemplateFixture(t *testing.T) templateFixture {
	t.Helper()
	q, pool := newTestDB(t)
	ctx := context.Background()
	user := createTestUser(t, q)
	tricks := NewTrickService(q, pool)
	trick, err := tricks.Create(ctx, user.ID, newTestUUID(t), named(uniqueName(t, "template")))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	return templateFixture{
		templates: NewTemplateService(pool, q, tricks),
		plans:     NewPlanService(pool, q, tricks),
		lists:     NewListService(q, pool),
		tricks:    tricks,
		owner:     user.ID,
		trick:     trick.ID,
		ctx:       ctx,
		t:         t,
	}
}

func (f templateFixture) create(name string) dbgen.PracticeTemplate {
	f.t.Helper()
	template, err := f.templates.Create(f.ctx, f.owner, newTestUUID(f.t), TemplateFields{Name: uniqueName(f.t, name)})
	if err != nil {
		f.t.Fatalf("create template: %v", err)
	}
	return template
}

func (f templateFixture) entries(templateID pgtype.UUID) []TemplateEntry {
	f.t.Helper()
	entries, err := f.templates.Entries(f.ctx, f.owner, templateID)
	if err != nil {
		f.t.Fatalf("Entries: %v", err)
	}
	return entries
}

func TestTemplateService_EntriesKeepTheirOwnBar(t *testing.T) {
	f := newTemplateFixture(t)
	template := f.create("warmup")

	note := "stretch for five minutes"
	if _, err := f.templates.AddEntry(f.ctx, f.owner, template.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindNote, Note: &note,
	}); err != nil {
		t.Fatalf("AddEntry note: %v", err)
	}
	if _, err := f.templates.AddEntry(f.ctx, f.owner, template.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &f.trick,
		Bar: &Bar{
			Metric: dbgen.MetricDuration, Stat: dbgen.CriterionStatTotal,
			Comparator: dbgen.ComparatorGte, Target: 600,
		},
		Alarm: true,
	}); err != nil {
		t.Fatalf("AddEntry trick: %v", err)
	}

	entries := f.entries(template.ID)
	if len(entries) != 2 {
		t.Fatalf("got %d entries, want 2", len(entries))
	}
	if entries[0].Item.Kind != dbgen.PlanItemKindNote {
		t.Errorf("first entry = %s, want the note that was added first", entries[0].Item.Kind)
	}
	bar := entries[1].Bar
	if bar == nil || !entries[1].FromOverride {
		t.Fatalf("the trick entry lost its own bar: %+v", entries[1])
	}
	if bar.Target != 600 || bar.Metric != dbgen.MetricDuration {
		t.Errorf("bar = %+v, want ten minutes of duration", bar)
	}
	if !entries[1].Item.Alarm {
		t.Error("the alarm should survive being stored on the template")
	}
}

func TestTemplateService_AReviewSlotIsAllowedInATemplate(t *testing.T) {
	f := newTemplateFixture(t)
	template := f.create("review-day")
	if _, err := f.templates.AddEntry(f.ctx, f.owner, template.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindReviewSlot,
	}); err != nil {
		t.Fatalf("AddEntry review slot: %v", err)
	}
	entries := f.entries(template.ID)
	if len(entries) != 1 || entries[0].Item.Kind != dbgen.PlanItemKindReviewSlot {
		t.Fatalf("entries = %+v, want one review slot waiting for the scheduler", entries)
	}
}

func TestTemplateService_RejectsANamelessTemplate(t *testing.T) {
	f := newTemplateFixture(t)
	if _, err := f.templates.Create(f.ctx, f.owner, newTestUUID(t), TemplateFields{Name: "   "}); !errors.Is(err, ErrInvalidTemplate) {
		t.Errorf("Create without a name = %v, want ErrInvalidTemplate", err)
	}
}

func TestTemplateService_StampsOutAPlan(t *testing.T) {
	f := newTemplateFixture(t)
	template := f.create("routine")
	note := "shoulders"
	if _, err := f.templates.AddEntry(f.ctx, f.owner, template.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindNote, Note: &note,
	}); err != nil {
		t.Fatalf("AddEntry note: %v", err)
	}
	if _, err := f.templates.AddEntry(f.ctx, f.owner, template.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &f.trick,
		Bar: &Bar{
			Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatCount,
			Comparator: dbgen.ComparatorGte, Target: 10,
		},
	}); err != nil {
		t.Fatalf("AddEntry trick: %v", err)
	}

	day := time.Now().AddDate(0, 0, 1)
	plan, err := f.templates.Stamp(f.ctx, f.owner, template.ID, newTestUUID(t), &day)
	if err != nil {
		t.Fatalf("Stamp: %v", err)
	}
	if plan.Status != dbgen.SessionStatusPlanned {
		t.Errorf("status = %s, want planned", plan.Status)
	}
	if !plan.TemplateID.Valid || plan.TemplateID != template.ID {
		t.Error("a stamped plan should record the template it came from")
	}

	views, err := f.plans.Entries(f.ctx, f.owner, plan.ID)
	if err != nil {
		t.Fatalf("plan Entries: %v", err)
	}
	if len(views) != 2 {
		t.Fatalf("stamped %d entries, want 2", len(views))
	}
	if views[0].Item.Kind != dbgen.PlanItemKindNote {
		t.Errorf("first stamped entry = %s, want the template's order kept", views[0].Item.Kind)
	}
	if views[1].Bar == nil || views[1].Bar.Target != 10 || !views[1].FromOverride {
		t.Errorf("the entry's own bar did not survive stamping: %+v", views[1].Bar)
	}
	// A stamped plan is an ordinary plan: nothing has been thrown yet,
	// so its gates read zero.
	if views[1].Done || views[1].Progress.Achieved != 0 {
		t.Errorf("a fresh plan should start untouched, got %+v", views[1].Progress)
	}

	// Editing the plan does not reach back into the template.
	if err := f.plans.RemoveEntry(f.ctx, f.owner, views[0].Item.ID); err != nil {
		t.Fatalf("RemoveEntry: %v", err)
	}
	if got := len(f.entries(template.ID)); got != 2 {
		t.Errorf("template has %d entries after editing the plan, want its own 2", got)
	}
}

func TestTemplateService_FromSessionCopiesThePlan(t *testing.T) {
	f := newTemplateFixture(t)
	plan, err := f.plans.UpNext(f.ctx, f.owner)
	if err != nil {
		t.Fatalf("UpNext: %v", err)
	}
	if _, err := f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &f.trick,
		Bar: &Bar{
			Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatBest,
			Comparator: dbgen.ComparatorGte, Target: 50,
		},
	}); err != nil {
		t.Fatalf("AddEntry: %v", err)
	}
	if _, err := f.plans.Start(f.ctx, f.owner, plan.ID, time.Now()); err != nil {
		t.Fatalf("Start: %v", err)
	}

	template, err := f.templates.FromSession(f.ctx, f.owner, plan.ID, newTestUUID(t), TemplateFields{
		Name: uniqueName(t, "that went well"),
	})
	if err != nil {
		t.Fatalf("FromSession: %v", err)
	}
	entries := f.entries(template.ID)
	if len(entries) != 1 {
		t.Fatalf("copied %d entries, want 1", len(entries))
	}
	if entries[0].Bar == nil || entries[0].Bar.Target != 50 {
		t.Errorf("bar = %+v, want the session's own 50", entries[0].Bar)
	}
	if entries[0].Item.TrickID != f.trick {
		t.Error("the copied entry should name the same trick")
	}
}

func TestTemplateService_FromListIsOneEntryPerTrick(t *testing.T) {
	f := newTemplateFixture(t)
	list, err := f.lists.Create(f.ctx, f.owner, newTestUUID(t), ListFields{
		Name: uniqueName(t, "drills"), Visibility: dbgen.ListVisibilityPrivate,
	})
	if err != nil {
		t.Fatalf("create list: %v", err)
	}
	second, err := f.tricks.Create(f.ctx, f.owner, newTestUUID(t), named(uniqueName(t, "second")))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	for _, trick := range []pgtype.UUID{f.trick, second.ID} {
		if err := f.lists.AddTrick(f.ctx, f.owner, list.ID, trick); err != nil {
			t.Fatalf("AddTrick: %v", err)
		}
	}

	template, err := f.templates.FromList(f.ctx, f.owner, list.ID, newTestUUID(t), TemplateFields{
		Name: uniqueName(t, "from a list"),
	})
	if err != nil {
		t.Fatalf("FromList: %v", err)
	}
	entries := f.entries(template.ID)
	if len(entries) != 2 {
		t.Fatalf("got %d entries, want one per list item", len(entries))
	}
	for _, e := range entries {
		if e.Item.Kind != dbgen.PlanItemKindTrick {
			t.Errorf("entry kind = %s, want trick", e.Item.Kind)
		}
		if e.Bar != nil {
			t.Errorf("a list says nothing about what counts as practice, so the entry should have no bar: %+v", e.Bar)
		}
	}
}

func TestTemplateService_MovingAnEntryReorders(t *testing.T) {
	f := newTemplateFixture(t)
	template := f.create("order")
	ids := make([]pgtype.UUID, 3)
	for i := range ids {
		note := "step"
		item, err := f.templates.AddEntry(f.ctx, f.owner, template.ID, newTestUUID(t), PlanEntry{
			Kind: dbgen.PlanItemKindNote, Note: &note,
		})
		if err != nil {
			t.Fatalf("AddEntry: %v", err)
		}
		ids[i] = item.ID
	}
	if _, err := f.templates.MoveEntry(f.ctx, f.owner, ids[2], nil, &ids[0]); err != nil {
		t.Fatalf("MoveEntry: %v", err)
	}
	entries := f.entries(template.ID)
	if entries[0].Item.ID != ids[2] {
		t.Error("the moved entry should now be first")
	}

	// A neighbour from another template is not a position in this one.
	other := f.create("elsewhere")
	note := "step"
	outside, err := f.templates.AddEntry(f.ctx, f.owner, other.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindNote, Note: &note,
	})
	if err != nil {
		t.Fatalf("AddEntry elsewhere: %v", err)
	}
	if _, err := f.templates.MoveEntry(f.ctx, f.owner, ids[0], &outside.ID, nil); !errors.Is(err, ErrInvalidPlanItem) {
		t.Errorf("MoveEntry next to a stranger = %v, want ErrInvalidPlanItem", err)
	}
}

func TestTemplateService_OnlyTheOwnerSeesATemplate(t *testing.T) {
	f := newTemplateFixture(t)
	template := f.create("mine")
	q, pool := newTestDB(t)
	stranger := createTestUser(t, q)
	theirs := NewTemplateService(pool, q, NewTrickService(q, pool))

	if _, err := theirs.Get(f.ctx, stranger.ID, template.ID); !errors.Is(err, ErrForbidden) {
		t.Errorf("Get someone else's template = %v, want ErrForbidden", err)
	}
	if _, err := theirs.Stamp(f.ctx, stranger.ID, template.ID, newTestUUID(t), nil); !errors.Is(err, ErrForbidden) {
		t.Errorf("Stamp someone else's template = %v, want ErrForbidden", err)
	}
}
