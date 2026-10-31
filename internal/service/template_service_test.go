package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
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
	q         *dbgen.Queries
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
	trick := must.OK(tricks.Create(ctx, user.ID, newTestUUID(t), named("template")))(t, "create trick")
	return templateFixture{
		templates: NewTemplateService(pool, q, tricks),
		plans:     NewPlanService(pool, q, tricks),
		lists:     NewListService(q, pool),
		tricks:    tricks,
		q:         q,
		owner:     user.ID,
		trick:     trick.ID,
		ctx:       ctx,
		t:         t,
	}
}

func (f templateFixture) create(name string) dbgen.PracticeTemplate {
	f.t.Helper()
	template := must.OK(f.templates.Create(f.ctx, f.owner, newTestUUID(f.t), TemplateFields{Name: name}))(f.t, "create template")
	return template
}

func (f templateFixture) entries(templateID pgtype.UUID) []TemplateEntry {
	f.t.Helper()
	entries := must.OK(f.templates.Entries(f.ctx, f.owner, templateID))(f.t, "Entries")
	return entries
}

func TestTemplateService_EntriesKeepTheirOwnBar(t *testing.T) {
	f := newTemplateFixture(t)
	template := f.create("warmup")

	note := "stretch for five minutes"
	_, err := f.templates.AddEntry(f.ctx, f.owner, template.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindNote, Note: &note,
	})
	require.NoError(t, err, "AddEntry note")
	must.OK(f.templates.AddEntry(f.ctx, f.owner, template.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &f.trick,
		Bar: &Bar{
			Metric: dbgen.MetricDuration, Stat: dbgen.CriterionStatTotal,
			Comparator: dbgen.ComparatorGte, Target: 600,
		},
		Alarm: true,
	}))(t, "AddEntry trick")

	entries := f.entries(template.ID)
	require.Len(t, entries, 2)
	assert.Equal(t, dbgen.PlanItemKindNote, entries[0].Item.Kind)
	bar := entries[1].Bar
	require.NotNil(t, bar, "the trick entry lost its own bar: %+v", entries[1])
	require.True(t, entries[1].FromOverride)
	assert.InDelta(t, 600, bar.Target, 1e-9)
	assert.Equal(t, dbgen.MetricDuration, bar.Metric)
	assert.True(t, entries[1].Item.Alarm, "the alarm should survive being stored on the template")
}

func TestTemplateService_AReviewSlotIsAllowedInATemplate(t *testing.T) {
	f := newTemplateFixture(t)
	template := f.create("review-day")
	must.OK(f.templates.AddEntry(f.ctx, f.owner, template.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindReviewSlot,
	}))(t, "AddEntry review slot")
	entries := f.entries(template.ID)
	require.Len(t, entries, 1)
	require.Equal(t, dbgen.PlanItemKindReviewSlot, entries[0].Item.Kind)
}

func TestTemplateService_RejectsANamelessTemplate(t *testing.T) {
	f := newTemplateFixture(t)
	_, err := f.templates.Create(f.ctx, f.owner, newTestUUID(t), TemplateFields{Name: "   "})
	require.ErrorIs(t, err, ErrInvalidTemplate)
}

func TestTemplateService_StampsOutAPlan(t *testing.T) {
	f := newTemplateFixture(t)
	template := f.create("routine")
	note := "shoulders"
	_, err := f.templates.AddEntry(f.ctx, f.owner, template.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindNote, Note: &note,
	})
	require.NoError(t, err, "AddEntry note")
	must.OK(f.templates.AddEntry(f.ctx, f.owner, template.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &f.trick,
		Bar: &Bar{
			Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatCount,
			Comparator: dbgen.ComparatorGte, Target: 10,
		},
	}))(t, "AddEntry trick")

	day := time.Now().AddDate(0, 0, 1)
	plan, err := f.templates.Stamp(f.ctx, f.owner, template.ID, newTestUUID(t), &day)
	require.NoError(t, err, "Stamp")
	assert.Equal(t, dbgen.SessionStatusPlanned, plan.Status)
	assert.True(t, plan.TemplateID.Valid, "a stamped plan should record the template it came from")
	assert.Equal(t, template.ID, plan.TemplateID, "a stamped plan should record the template it came from")

	views, err := f.plans.Entries(f.ctx, f.owner, plan.ID)
	require.NoError(t, err, "plan Entries")
	require.Len(t, views, 2)
	assert.Equal(t, dbgen.PlanItemKindNote, views[0].Item.Kind)
	assert.NotNil(t, views[1].Bar)
	assert.InDelta(t, 10, views[1].Bar.Target, 1e-9)
	assert.True(t, views[1].FromOverride, "the entry's own bar did not survive stamping: %+v", views[1].Bar)
	// A stamped plan is an ordinary plan: nothing has been thrown yet,
	// so its gates read zero.
	assert.False(t, views[1].Done, "a fresh plan should start untouched, got %+v", views[1].Progress)
	assert.InDelta(t, 0, views[1].Progress.Achieved, 1e-9)

	// Editing the plan does not reach back into the template.
	require.NoError(t, f.plans.RemoveEntry(f.ctx, f.owner, views[0].Item.ID), "RemoveEntry")
	got := len(f.entries(template.ID))
	assert.Equal(t, 2, got)
}

func TestTemplateService_FromSessionCopiesThePlan(t *testing.T) {
	f := newTemplateFixture(t)
	plan, err := f.plans.UpNext(f.ctx, f.owner)
	require.NoError(t, err, "UpNext")
	must.OK(f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &f.trick,
		Bar: &Bar{
			Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatBest,
			Comparator: dbgen.ComparatorGte, Target: 50,
		},
	}))(t, "AddEntry")
	must.OK(f.plans.Start(f.ctx, f.owner, plan.ID, time.Now()))(t, "Start")

	template := must.OK(f.templates.FromSession(f.ctx, f.owner, plan.ID, newTestUUID(t), TemplateFields{
		Name: "that went well",
	}))(t, "FromSession")
	entries := f.entries(template.ID)
	require.Len(t, entries, 1)
	assert.NotNil(t, entries[0].Bar)
	assert.InDelta(t, 50, entries[0].Bar.Target, 1e-9)
	assert.Equal(t, f.trick, entries[0].Item.TrickID, "the copied entry should name the same trick")
}

func TestTemplateService_FromListIsOneEntryPerTrick(t *testing.T) {
	f := newTemplateFixture(t)
	list, err := f.lists.Create(f.ctx, f.owner, newTestUUID(t), ListFields{
		Name: "drills", Visibility: dbgen.ListVisibilityPrivate,
	})
	require.NoError(t, err, "create list")
	second, err := f.tricks.Create(f.ctx, f.owner, newTestUUID(t), named("second"))
	require.NoError(t, err, "create trick")
	for _, trick := range []pgtype.UUID{f.trick, second.ID} {
		require.NoError(t, f.lists.AddTrick(f.ctx, f.owner, list.ID, trick), "AddTrick")
	}

	template := must.OK(f.templates.FromList(f.ctx, f.owner, list.ID, newTestUUID(t), TemplateFields{
		Name: "from a list",
	}))(t, "FromList")
	entries := f.entries(template.ID)
	require.Len(t, entries, 2)
	for _, e := range entries {
		assert.Equal(t, dbgen.PlanItemKindTrick, e.Item.Kind)
		assert.Nil(t, e.Bar)
	}
}

func TestTemplateService_MovingAnEntryReorders(t *testing.T) {
	f := newTemplateFixture(t)
	template := f.create("order")
	ids := make([]pgtype.UUID, 3)
	for i := range ids {
		note := "step"
		item := must.OK(f.templates.AddEntry(f.ctx, f.owner, template.ID, newTestUUID(t), PlanEntry{
			Kind: dbgen.PlanItemKindNote, Note: &note,
		}))(t, "AddEntry")
		ids[i] = item.ID
	}
	_, err := f.templates.MoveEntry(f.ctx, f.owner, ids[2], nil, &ids[0])
	require.NoError(t, err, "MoveEntry")
	entries := f.entries(template.ID)
	assert.Equal(t, ids[2], entries[0].Item.ID, "the moved entry should now be first")

	// A neighbour from another template is not a position in this one.
	other := f.create("elsewhere")
	note := "step"
	outside, err := f.templates.AddEntry(f.ctx, f.owner, other.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindNote, Note: &note,
	})
	require.NoError(t, err, "AddEntry elsewhere")
	_, err = f.templates.MoveEntry(f.ctx, f.owner, ids[0], &outside.ID, nil)
	require.ErrorIs(t, err, ErrInvalidPlanItem)
}

func TestTemplateService_OnlyTheOwnerSeesATemplate(t *testing.T) {
	f := newTemplateFixture(t)
	template := f.create("mine")
	stranger := createTestUser(t, f.q)

	_, err := f.templates.Get(f.ctx, stranger.ID, template.ID)
	require.ErrorIs(t, err, ErrForbidden)
	_, err = f.templates.Stamp(f.ctx, stranger.ID, template.ID, newTestUUID(t), nil)
	require.ErrorIs(t, err, ErrForbidden)
}
