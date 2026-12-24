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

// planFixture is a user with a trick and the three services a plan needs.
type planFixture struct {
	plans    *PlanService
	criteria *CriterionService
	logs     *PracticeLogService
	pyramids *PyramidService
	tricks   *TrickService
	owner    pgtype.UUID
	trick    pgtype.UUID
	ctx      context.Context
	t        *testing.T
}

func newPlanFixture(t *testing.T) planFixture {
	t.Helper()
	q, pool := newTestDB(t)
	ctx := context.Background()
	user := createTestUser(t, q)
	tricks := NewTrickService(q, pool)
	trick := must.OK(tricks.Create(ctx, user.ID, newTestUUID(t), named("plan")))(t, "create trick")
	return planFixture{
		plans:    NewPlanService(pool, q, tricks),
		criteria: NewCriterionService(q, tricks),
		logs:     NewPracticeLogService(q, pool),
		pyramids: NewPyramidService(pool, q),
		tricks:   tricks,
		owner:    user.ID,
		trick:    trick.ID,
		ctx:      ctx,
		t:        t,
	}
}

// log records one attempt at the fixture's trick in a session.
func (f planFixture) log(session pgtype.UUID, metric dbgen.Metric, attempts int32, value float64) {
	f.t.Helper()
	grain := dbgen.GrainObservation
	if attempts > 1 {
		grain = dbgen.GrainSummary
	}
	sum := value * float64(attempts)
	must.OK(f.logs.Create(f.ctx, f.owner, CreateLogParams{
		ID:          newTestUUID(f.t),
		SessionID:   session,
		TrickID:     f.trick,
		Metric:      metric,
		Grain:       grain,
		Attempts:    attempts,
		SumValue:    &sum,
		MaxValue:    &value,
		MinValue:    &value,
		PerformedAt: time.Now(),
	}))(f.t, "log")
}

// entry reads back the single entry of a plan with its progress.
func (f planFixture) entry(session pgtype.UUID) EntryView {
	f.t.Helper()
	views := must.OK(f.plans.Entries(f.ctx, f.owner, session))(f.t, "Entries")
	require.Len(f.t, views, 1)
	return views[0]
}

func TestPlanService_UpNextIsOneUndatedPlan(t *testing.T) {
	f := newPlanFixture(t)

	first, err := f.plans.UpNext(f.ctx, f.owner)
	require.NoError(t, err, "UpNext")
	assert.Equal(t, dbgen.SessionStatusPlanned, first.Status)
	// A plan has not happened, so it must not look like practice.
	assert.False(t, first.StartedAt.Valid, "a plan should have no started_at")
	again := must.OK(f.plans.UpNext(f.ctx, f.owner))(t, "UpNext again")
	assert.Equal(t, first.ID, again.ID, "UpNext should return the same queue, not make a second one")
}

func TestPlanService_RepsGate(t *testing.T) {
	// "10 attempts at 5 ball", counted two ways. practice_log_guard
	// keeps observations and summaries apart within one (session,
	// trick, metric), so each way gets its own plan -- which is the
	// comparison worth making anyway: the gate sums attempts, not rows,
	// so ten logged one by one and ten logged as one summary both
	// clear it.
	for _, tc := range []struct {
		name     string
		attempts []int32
	}{
		{"one attempt at a time", []int32{1, 1, 1, 1, 1, 1, 1, 1, 1, 1}},
		{"one summary of ten", []int32{10}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := newPlanFixture(t)
			plan, err := f.plans.UpNext(f.ctx, f.owner)
			require.NoError(t, err, "UpNext")
			must.OK(f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
				Kind:    dbgen.PlanItemKindTrick,
				TrickID: &f.trick,
				Bar: &Bar{
					Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatCount,
					Comparator: dbgen.ComparatorGte, Target: 10,
				},
			}))(t, "AddEntry")

			v := f.entry(plan.ID)
			assert.False(t, v.Done, "an untouched gate = %+v, want 0 of 10 and not done", v.Progress)
			assert.InDelta(t, 0, v.Progress.Achieved, 1e-9)
			assert.InDelta(t, 10, v.Progress.Remaining, 1e-9)

			started := must.OK(f.plans.Start(f.ctx, f.owner, plan.ID, time.Now()))(t, "Start")
			for i, attempts := range tc.attempts {
				f.log(started.ID, dbgen.MetricCatches, attempts, 30)
				if i == len(tc.attempts)-1 {
					break
				}
				require.False(t, f.entry(plan.ID).Done, "the gate closed early, after %d of 10 attempts", i+1)
			}
			v = f.entry(plan.ID)
			assert.True(t, v.Done, "after ten attempts = %+v, want done with nothing remaining", v.Progress)
			assert.InDelta(t, 10, v.Progress.Achieved, 1e-9)
			assert.InDelta(t, 0, v.Progress.Remaining, 1e-9)
			assert.False(t, v.Progress.Limit, "a gte gate is a target, not a limit")
			assert.False(t, v.Progress.Breached, "a gte gate is a target, not a limit")
		})
	}
}

func TestPlanService_DurationLimitIsABudget(t *testing.T) {
	f := newPlanFixture(t)
	plan, err := f.plans.UpNext(f.ctx, f.owner)
	require.NoError(t, err, "UpNext")
	// "at most 15 minutes of 7 ball", ringing when the budget is up.
	must.OK(f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
		Kind:    dbgen.PlanItemKindTrick,
		TrickID: &f.trick,
		Alarm:   true,
		Bar: &Bar{
			Metric: dbgen.MetricDuration, Stat: dbgen.CriterionStatTotal,
			Comparator: dbgen.ComparatorLte, Target: 900,
		},
	}))(t, "AddEntry")
	started := must.OK(f.plans.Start(f.ctx, f.owner, plan.ID, time.Now()))(t, "Start")

	// The point of the target/limit split: a budget is respected from
	// the start, and respecting it must not tick the entry off.
	v := f.entry(plan.ID)
	assert.True(t, v.Progress.Met)
	assert.False(t, v.Done, "an untouched limit = %+v, want met but not done", v.Progress)
	assert.NotNil(t, v.RingsAt)
	assert.InDelta(t, 900, *v.RingsAt, 1e-9)

	f.log(started.ID, dbgen.MetricDuration, 1, 300)
	v = f.entry(plan.ID)
	assert.True(t, v.Progress.Met)
	assert.InDelta(t, 600, v.Progress.Remaining, 1e-9)

	f.log(started.ID, dbgen.MetricDuration, 1, 700)
	v = f.entry(plan.ID)
	assert.False(t, v.Progress.Met)
	assert.True(t, v.Progress.Breached)
	assert.False(t, v.Done, "a breached limit is over, not achieved")
	assert.InDelta(t, 0, v.Progress.Remaining, 1e-9)
}

func TestPlanService_OverrideBeatsTheTricksCriterion(t *testing.T) {
	f := newPlanFixture(t)
	// The trick's baseline: 50 catches in a run.
	_, err := f.criteria.Set(f.ctx, f.owner, newTestUUID(t), f.trick, Bar{
		Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatBest,
		Comparator: dbgen.ComparatorGte, Target: 50,
	})
	require.NoError(t, err, "Set criterion")
	plan, err := f.plans.UpNext(f.ctx, f.owner)
	require.NoError(t, err, "UpNext")
	item, err := f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &f.trick,
	})
	require.NoError(t, err, "AddEntry")
	started, err := f.plans.Start(f.ctx, f.owner, plan.ID, time.Now())
	require.NoError(t, err, "Start")

	// With no override, the entry inherits the trick's bar.
	v := f.entry(plan.ID)
	require.NotNil(t, v.Bar, "inherited bar = %+v (override=%v), want the trick's 50", v.Bar, v.FromOverride)
	require.False(t, v.FromOverride, "inherited bar = %+v (override=%v), want the trick's 50", v.Bar, v.FromOverride)
	require.InDelta(t, 50, v.Bar.Target, 1e-9, "inherited bar = %+v (override=%v), want the trick's 50", v.Bar, v.FromOverride)
	f.log(started.ID, dbgen.MetricCatches, 1, 20)
	assert.False(t, f.entry(plan.ID).Done, "20 catches should not meet a bar of 50")

	// An easy warmup bar on this entry: 20 is enough here.
	must.OK(f.plans.UpdateEntry(f.ctx, f.owner, item.ID, nil, &Bar{
		Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatBest,
		Comparator: dbgen.ComparatorGte, Target: 20,
	}, false))(t, "UpdateEntry")
	v = f.entry(plan.ID)
	assert.True(t, v.FromOverride, "with a warmup override = %+v (override=%v), want done", v.Progress, v.FromOverride)
	assert.True(t, v.Done, "with a warmup override = %+v (override=%v), want done", v.Progress, v.FromOverride)
}

func TestPlanService_RejectsAnAlarmWithoutADurationGate(t *testing.T) {
	f := newPlanFixture(t)
	plan, err := f.plans.UpNext(f.ctx, f.owner)
	require.NoError(t, err, "UpNext")
	_, err = f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &f.trick, Alarm: true,
		Bar: &Bar{
			Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatCount,
			Comparator: dbgen.ComparatorGte, Target: 10,
		},
	})
	require.ErrorIs(t, err, ErrInvalidPlanItem)
}

func TestPlanService_EntriesAreOrderedAndMovable(t *testing.T) {
	f := newPlanFixture(t)
	plan, err := f.plans.UpNext(f.ctx, f.owner)
	require.NoError(t, err, "UpNext")
	var ids []pgtype.UUID
	for _, text := range []string{"stretch", "warm up", "cool down"} {
		item := must.OK(f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
			Kind: dbgen.PlanItemKindNote, Note: &text,
		}))(t, "AddEntry %q", text)
		ids = append(ids, item.ID)
	}
	order := func() []pgtype.UUID {
		views := must.OK(f.plans.Entries(f.ctx, f.owner, plan.ID))(t, "Entries")
		out := make([]pgtype.UUID, len(views))
		for i, v := range views {
			out[i] = v.Item.ID
		}
		return out
	}
	got := order()
	require.Equal(t, ids[0], got[0])
	require.Equal(t, ids[2], got[2])
	// Move the last entry to the front.
	must.OK(f.plans.MoveEntry(f.ctx, f.owner, ids[2], nil, &ids[0]))(t, "MoveEntry")
	got = order()
	assert.Equal(t, ids[2], got[0])
}

func TestPlanService_EntriesIncludeOnlyReadableTricks(t *testing.T) {
	f := newPlanFixture(t)
	plan := must.OK(f.plans.UpNext(f.ctx, f.owner))(t)
	other := must.OK(f.plans.tricks.Create(f.ctx, f.owner, newTestUUID(t), TrickFields{
		Siteswap: "441",
	}))(t)
	for _, id := range []pgtype.UUID{f.trick, other.ID, f.trick} {
		must.OK(f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
			Kind: dbgen.PlanItemKindTrick, TrickID: &id,
		}))(t)
	}
	views := must.OK(f.plans.Entries(f.ctx, f.owner, plan.ID))(t)
	require.Len(t, views, 3)
	require.NotNil(t, views[0].Trick)
	require.NotNil(t, views[1].Trick)
	assert.Equal(t, f.trick, views[0].Trick.ID)
	assert.Equal(t, "441", views[1].Trick.Siteswap)
	assert.Same(t, views[0].Trick, views[2].Trick)
	require.NoError(t, f.plans.tricks.Delete(f.ctx, f.owner, other.ID))
	views = must.OK(f.plans.Entries(f.ctx, f.owner, plan.ID))(t)
	require.Len(t, views, 3)
	assert.Nil(t, views[1].Trick)
}

func TestPlanService_PlansStayOutOfTheSessionHistory(t *testing.T) {
	f := newPlanFixture(t)
	sessions := NewPracticeSessionService(f.plans.db, f.plans.q)
	plan, err := f.plans.UpNext(f.ctx, f.owner)
	require.NoError(t, err, "UpNext")
	list, err := sessions.List(f.ctx, f.owner)
	require.NoError(t, err, "List sessions")
	for _, s := range list {
		require.NotEqual(t, plan.ID, s.ID, "a plan should not appear in the session history until it starts")
	}
	must.OK(f.plans.Start(f.ctx, f.owner, plan.ID, time.Now()))(t, "Start")
	list = must.OK(sessions.List(f.ctx, f.owner))(t, "List sessions")
	var found bool
	for _, s := range list {
		found = found || s.ID == plan.ID
	}
	assert.True(t, found, "a started plan should appear in the session history")
}

func TestPlanService_PlansAreNotReachableAsSessions(t *testing.T) {
	f := newPlanFixture(t)
	sessions := NewPracticeSessionService(f.plans.db, f.plans.q)
	plan, err := f.plans.UpNext(f.ctx, f.owner)
	require.NoError(t, err, "UpNext")
	// started_at is NULL on a plan, so rendering one as a session would
	// show the zero date. The session endpoints do not serve plans.
	_, err = sessions.Get(f.ctx, f.owner, plan.ID)
	require.ErrorIs(t, err, ErrNotFound)
	_, err = sessions.End(f.ctx, f.owner, plan.ID, time.Now())
	require.ErrorIs(t, err, ErrNotFound)
	started, err := f.plans.Start(f.ctx, f.owner, plan.ID, time.Now())
	require.NoError(t, err, "Start")
	must.OK(sessions.Get(f.ctx, f.owner, started.ID))(t)
}

// Where and what a session is meant to be are set when it is planned, so
// they stay editable while it is still a plan -- and each field is saved
// from its own input, so writing one must leave the other alone.
func TestPlanService_PlanDetailsStayEditable(t *testing.T) {
	f := newPlanFixture(t)
	sessions := NewPracticeSessionService(f.plans.db, f.plans.q)
	plan, err := f.plans.UpNext(f.ctx, f.owner)
	require.NoError(t, err, "UpNext")

	gym := "the gym"
	withLocation, err := sessions.UpdateDetails(f.ctx, f.owner, plan.ID, &gym, nil)
	require.NoError(t, err, "set a plan's location")
	assert.Equal(t, gym, withLocation.Location.String)

	warmups := "five minutes of warmups first"
	withNote, err := sessions.UpdateDetails(f.ctx, f.owner, plan.ID, nil, &warmups)
	require.NoError(t, err, "set a plan's note")
	assert.Equal(t, warmups, withNote.Note.String)
	assert.Equal(t, gym, withNote.Location.String)

	empty := ""
	cleared := must.OK(sessions.UpdateDetails(f.ctx, f.owner, plan.ID, &empty, nil))(t, "clear a plan's location")
	assert.False(t, cleared.Location.Valid, "location = %q, want an empty one to clear it", cleared.Location.String)
	assert.Equal(t, warmups, cleared.Note.String, "clearing the location took the note with it")
}
