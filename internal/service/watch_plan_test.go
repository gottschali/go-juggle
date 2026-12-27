package service

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
)

func TestWatchDocument(t *testing.T) {
	f := newPlanFixture(t)
	box := must.OK(f.tricks.Create(f.ctx, f.owner, newTestUUID(t), TrickFields{Siteswap: "51", Prop: dbgen.NullPropKind{PropKind: dbgen.PropKindClubs, Valid: true}}))(t)
	f.log(pgtype.UUID{}, dbgen.MetricCatches, 1, 80)
	f.log(pgtype.UUID{}, dbgen.MetricDuration, 1, 25.5)

	day := time.Date(2026, 12, 27, 0, 0, 0, 0, time.UTC)
	dated := must.OK(f.plans.Create(f.ctx, f.owner, newTestUUID(t), &day, nil, nil))(t)
	unsent := must.OK(f.plans.Create(f.ctx, f.owner, newTestUUID(t), &day, nil, nil))(t)
	upNext := must.OK(f.plans.Create(f.ctx, f.owner, newTestUUID(t), nil, nil, nil))(t)
	add := func(plan pgtype.UUID, e PlanEntry) {
		must.OK(f.plans.AddEntry(f.ctx, f.owner, plan, newTestUUID(t), e))(t)
	}
	bar := func(m dbgen.Metric, s dbgen.CriterionStat, c dbgen.Comparator, target float64) *Bar {
		return &Bar{Metric: m, Stat: s, Comparator: c, Target: target}
	}
	trick := PlanEntry{Kind: dbgen.PlanItemKindTrick, TrickID: &f.trick}
	add(dated.ID, PlanEntry{Kind: dbgen.PlanItemKindNote, Note: new("warm up")})
	add(dated.ID, PlanEntry{Kind: dbgen.PlanItemKindTrick, TrickID: &box.ID, Bar: bar(dbgen.MetricCatches, dbgen.CriterionStatBest, dbgen.ComparatorGte, 49.5)})
	add(dated.ID, PlanEntry{Kind: dbgen.PlanItemKindReviewSlot})
	add(dated.ID, trick)
	for _, b := range []*Bar{
		bar(dbgen.MetricCatches, dbgen.CriterionStatCount, dbgen.ComparatorGte, 10),
		bar(dbgen.MetricDuration, dbgen.CriterionStatTotal, dbgen.ComparatorGte, 120),
		bar(dbgen.MetricDuration, dbgen.CriterionStatTotal, dbgen.ComparatorLte, 600),
	} {
		trick.Bar = b
		add(upNext.ID, trick)
	}

	doc := must.OK(f.plans.WatchDocument(f.ctx, f.owner))(t)
	assert.Empty(t, doc.Plans, "nothing was sent")
	require.Len(t, doc.Tricks, 1, "what was practised")
	assert.Equal(t, &DocumentBest{Catches: 80, Seconds: 25.5}, doc.Tricks[0].Best)

	for _, id := range []pgtype.UUID{upNext.ID, dated.ID} {
		must.OK(f.plans.SendToWatch(f.ctx, f.owner, id, true))(t)
	}
	doc = must.OK(f.plans.WatchDocument(f.ctx, f.owner))(t)
	require.Len(t, doc.Plans, 2)
	assert.Empty(t, doc.Tricks, "it is on a plan")
	first := doc.Plans[0]
	assert.Equal(t, dated.ID.String(), first.ID)
	assert.Equal(t, "Sun 27 Dec", first.Title)
	assert.Equal(t, "2026-12-27", first.Date)
	assert.Equal(t, []DocumentTrick{
		{TrickID: box.ID.String(), Name: "51", Siteswap: "51", Props: 3, PropType: "club", Goal: &DocumentGoal{Stat: "best", Catches: 50}},
		{TrickID: f.trick.String(), Name: doc.Plans[1].Items[0].Name, Best: &DocumentBest{Catches: 80, Seconds: 25.5}},
	}, withoutEntry(first.Items))
	assert.Equal(t, "Up next", doc.Plans[1].Title)
	goals := []*DocumentGoal{}
	for _, item := range doc.Plans[1].Items {
		goals = append(goals, item.Goal)
	}
	assert.Equal(t, []*DocumentGoal{{Stat: "runs", Runs: 10}, {Stat: "total", Seconds: 120}, nil}, goals, "a limit is no goal")

	assert.False(t, must.OK(f.plans.WatchState(f.ctx, f.owner, unsent.ID))(t).SentAt.Valid)
}

// withoutEntry leaves out the entry throws, which pkg/siteswap answers for.
func withoutEntry(tricks []DocumentTrick) []DocumentTrick {
	out := make([]DocumentTrick, len(tricks))
	for i, trick := range tricks {
		trick.Entry = ""
		out[i] = trick
	}
	return out
}

func TestWatchDocument_StaysSmall(t *testing.T) {
	f := newPlanFixture(t)
	add := func(entries int) pgtype.UUID {
		plan := must.OK(f.plans.Create(f.ctx, f.owner, newTestUUID(t), new(time.Now().AddDate(0, 0, entries)), nil, nil))(t)
		for i := range entries {
			trick := must.OK(f.tricks.Create(f.ctx, f.owner, newTestUUID(t), named(fmt.Sprintf("%d of %d %s", i, entries, strings.Repeat("x", 80)))))(t)
			must.OK(f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{Kind: dbgen.PlanItemKindTrick, TrickID: &trick.ID}))(t)
		}
		must.OK(f.plans.SendToWatch(f.ctx, f.owner, plan.ID, true))(t)
		return plan.ID
	}
	fetched := func(id pgtype.UUID) bool {
		return must.OK(f.plans.WatchState(f.ctx, f.owner, id))(t).FetchedAt.Valid
	}
	f.log(pgtype.UUID{}, dbgen.MetricCatches, 1, 80)
	small, large := add(5), add(60)
	doc := must.OK(f.plans.WatchDocument(f.ctx, f.owner))(t)
	require.Len(t, doc.Plans, 1)
	assert.Len(t, doc.Plans[0].Items, 5)
	assert.LessOrEqual(t, len(must.OK(json.Marshal(doc))(t)), maxPlanDocument)
	assert.True(t, fetched(small))
	assert.False(t, fetched(large), "it was left out")

	// A plan is never cut, and the first always goes.
	must.OK(f.plans.SendToWatch(f.ctx, f.owner, small, false))(t)
	doc = must.OK(f.plans.WatchDocument(f.ctx, f.owner))(t)
	require.Len(t, doc.Plans, 1)
	assert.Len(t, doc.Plans[0].Items, 60)
	assert.Empty(t, doc.Tricks)
}

func TestSendToWatch(t *testing.T) {
	f := newPlanFixture(t)
	plan := must.OK(f.plans.Create(f.ctx, f.owner, newTestUUID(t), nil, nil, nil))(t)
	entry := must.OK(f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{Kind: dbgen.PlanItemKindTrick, TrickID: &f.trick}))(t)
	state := func() WatchState { return must.OK(f.plans.WatchState(f.ctx, f.owner, plan.ID))(t) }

	assert.Equal(t, WatchState{}, state())
	sent := must.OK(f.plans.SendToWatch(f.ctx, f.owner, plan.ID, true))(t)
	assert.True(t, sent.SentAt.Valid)
	assert.False(t, state().FetchedAt.Valid)
	must.OK(f.plans.WatchDocument(f.ctx, f.owner))(t)
	assert.True(t, state().FetchedAt.Valid)
	assert.False(t, state().Changed)

	require.NoError(t, f.plans.RemoveEntry(f.ctx, f.owner, entry.ID))
	assert.True(t, state().Changed)
	must.OK(f.plans.WatchDocument(f.ctx, f.owner))(t)
	assert.False(t, state().Changed)

	must.OK(f.plans.SendToWatch(f.ctx, f.owner, plan.ID, false))(t)
	assert.Equal(t, WatchState{}, state())
	assert.Empty(t, must.OK(f.plans.WatchDocument(f.ctx, f.owner))(t).Plans)

	other := createTestUser(t, f.plans.q)
	_, err := f.plans.SendToWatch(f.ctx, other.ID, plan.ID, true)
	require.ErrorIs(t, err, ErrNotFound)
	_, err = f.plans.WatchState(f.ctx, other.ID, plan.ID)
	require.ErrorIs(t, err, ErrForbidden)
}
