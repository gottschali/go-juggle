package service

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"

	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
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
	trick := must.OK(f.tricks.Create(f.ctx, f.owner, newTestUUID(f.t), TrickFields{Siteswap: siteswap}))(f.t, "create %s", siteswap)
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
	require.NoError(t, err, "Create plan")
	must.OK(f.sessions.SetConstraints(f.ctx, f.owner, plan.ID, fiveBalls()))(t, "SetConstraints")
	for range 2 {
		must.OK(f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
			Kind: dbgen.PlanItemKindReviewSlot,
		}))(t, "AddEntry review slot")
	}
	filled := must.OK(f.reviews.FillReviewSlots(f.ctx, f.owner, plan.ID))(t, "FillReviewSlots")
	require.Len(t, filled, 1)
	require.Equal(t, five, filled[0].TrickID, "filled %d slots (%v), want just the five-ball trick", len(filled), filled)
}

func TestTrainingConstraints_Suggestions(t *testing.T) {
	f := newReviewFixture(t)
	five := f.siteswapTrick("744")
	three := f.siteswapTrick("531")
	f.due(five, 1)
	f.due(three, 2)

	stale, err := f.stats.LeastRecentlyPracticedConstrained(f.ctx, f.tricks, f.owner, 5, false, fiveBalls())
	require.NoError(t, err, "LeastRecentlyPracticedConstrained")
	assert.Len(t, stale, 1)
	assert.Equal(t, five, stale[0].Trick.ID, "suggestions kept to five balls = %d tricks, want only 744", len(stale))
	all, err := f.stats.LeastRecentlyPracticedConstrained(f.ctx, f.tricks, f.owner, 5, false, nil)
	require.NoError(t, err)
	assert.Len(t, all, 3, "unconstrained suggestions = %d, %v; want all 3", len(all), err)

	due := must.OK(f.reviews.DueConstrained(f.ctx, f.owner, time.Now(), 1, fiveBalls()))(t, "DueConstrained")
	// 531 is the more overdue, so a limit of one finds 744 only if the
	// constraints apply before the limit.
	assert.Len(t, due, 1)
	assert.Equal(t, five, due[0].Trick.ID)
}

func TestTrainingConstraints_SessionRoundTripAndClear(t *testing.T) {
	f := newReviewFixture(t)
	session := f.session()
	updated, err := f.sessions.SetConstraints(f.ctx, f.owner, session, fiveBalls())
	require.NoError(t, err, "SetConstraints")
	got, err := ParseConstraints(updated.Constraints)
	require.NoError(t, err, "stored constraints = %+v", got)
	require.NotNil(t, got, "stored constraints = %+v, %v", got, err)
	require.Equal(t, []int{5}, got.Props, "stored constraints = %+v, %v", got, err)
	cleared, err := f.sessions.SetConstraints(f.ctx, f.owner, session, nil)
	require.NoError(t, err, "clearing left %s", cleared.Constraints)
	assert.Nil(t, cleared.Constraints, "clearing left %s, %v", cleared.Constraints, err)
	_, err = f.sessions.SetConstraints(f.ctx, f.owner, session, &TrickConstraints{
		Props: []int{3}, Difficulty: []int{1, 10},
		Pattern: PatternConstraints{
			Period: PeriodConstraint{Mode: "range", Range: []int{1, 12}, Parity: "any"},
			Modes:  map[string]string{"color": "only"},
		},
	})
	assert.Error(t, err, "an unknown pattern field was stored")
}

func TestTrainingConstraints_TemplateStampsThem(t *testing.T) {
	f := newTemplateFixture(t)
	template := f.create("low ceiling")
	_, err := f.templates.SetConstraints(f.ctx, f.owner, template.ID, fiveBalls())
	require.NoError(t, err, "SetConstraints")
	day := time.Now().Add(24 * time.Hour)
	plan, err := f.templates.Stamp(f.ctx, f.owner, template.ID, newTestUUID(t), &day)
	require.NoError(t, err, "Stamp")
	got, err := ParseConstraints(plan.Constraints)
	require.NoError(t, err, "stamped plan's constraints = %+v", got)
	assert.NotNil(t, got, "stamped plan's constraints = %+v, %v", got, err)
	assert.Equal(t, []int{5}, got.Props, "stamped plan's constraints = %+v, %v", got, err)
}

func TestTrainingConstraints_SavedRoutineKeepsThem(t *testing.T) {
	f := newTemplateFixture(t)
	day := time.Now().Add(24 * time.Hour)
	plan, err := f.plans.Create(f.ctx, f.owner, newTestUUID(t), &day, nil, nil)
	require.NoError(t, err, "Create plan")
	must.OK(NewPracticeSessionService(f.templates.db, f.templates.q).SetConstraints(f.ctx, f.owner, plan.ID, fiveBalls()))(t, "SetConstraints")
	template, err := f.templates.FromSession(f.ctx, f.owner, plan.ID, newTestUUID(t), TemplateFields{Name: "from plan"})
	require.NoError(t, err, "FromSession")
	got, err := ParseConstraints(template.Constraints)
	require.NoError(t, err, "routine saved from a constrained plan = %+v", got)
	assert.NotNil(t, got, "routine saved from a constrained plan = %+v, %v", got, err)
	assert.Equal(t, []int{5}, got.Props, "routine saved from a constrained plan = %+v, %v", got, err)
}
