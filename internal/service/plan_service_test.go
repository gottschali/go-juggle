package service

import (
	"context"
	"errors"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

// planFixture is a user with a trick and the three services a plan needs.
type planFixture struct {
	plans    *PlanService
	criteria *CriterionService
	logs     *PracticeLogService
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
	trick, err := tricks.Create(ctx, user.ID, newTestUUID(t), named("plan"))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	return planFixture{
		plans:    NewPlanService(pool, q, tricks),
		criteria: NewCriterionService(q, tricks),
		logs:     NewPracticeLogService(q),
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
	if _, err := f.logs.Create(f.ctx, f.owner, CreateLogParams{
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
	}); err != nil {
		f.t.Fatalf("log: %v", err)
	}
}

// entry reads back the single entry of a plan with its progress.
func (f planFixture) entry(session pgtype.UUID) EntryView {
	f.t.Helper()
	views, err := f.plans.Entries(f.ctx, f.owner, session)
	if err != nil {
		f.t.Fatalf("Entries: %v", err)
	}
	if len(views) != 1 {
		f.t.Fatalf("got %d entries, want 1", len(views))
	}
	return views[0]
}

func TestPlanService_UpNextIsOneUndatedPlan(t *testing.T) {
	f := newPlanFixture(t)

	first, err := f.plans.UpNext(f.ctx, f.owner)
	if err != nil {
		t.Fatalf("UpNext: %v", err)
	}
	if first.Status != dbgen.SessionStatusPlanned {
		t.Errorf("status = %s, want planned", first.Status)
	}
	// A plan has not happened, so it must not look like practice.
	if first.StartedAt.Valid {
		t.Error("a plan should have no started_at")
	}
	again, err := f.plans.UpNext(f.ctx, f.owner)
	if err != nil {
		t.Fatalf("UpNext again: %v", err)
	}
	if again.ID != first.ID {
		t.Error("UpNext should return the same queue, not make a second one")
	}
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
			if err != nil {
				t.Fatalf("UpNext: %v", err)
			}
			if _, err := f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
				Kind:    dbgen.PlanItemKindTrick,
				TrickID: &f.trick,
				Bar: &Bar{
					Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatCount,
					Comparator: dbgen.ComparatorGte, Target: 10,
				},
			}); err != nil {
				t.Fatalf("AddEntry: %v", err)
			}

			if v := f.entry(plan.ID); v.Done || v.Progress.Achieved != 0 || v.Progress.Remaining != 10 {
				t.Errorf("an untouched gate = %+v, want 0 of 10 and not done", v.Progress)
			}

			started, err := f.plans.Start(f.ctx, f.owner, plan.ID, time.Now())
			if err != nil {
				t.Fatalf("Start: %v", err)
			}
			for i, attempts := range tc.attempts {
				f.log(started.ID, dbgen.MetricCatches, attempts, 30)
				if i == len(tc.attempts)-1 {
					break
				}
				if f.entry(plan.ID).Done {
					t.Fatalf("the gate closed early, after %d of 10 attempts", i+1)
				}
			}
			v := f.entry(plan.ID)
			if !v.Done || v.Progress.Achieved != 10 || v.Progress.Remaining != 0 {
				t.Errorf("after ten attempts = %+v, want done with nothing remaining", v.Progress)
			}
			if v.Progress.Limit || v.Progress.Breached {
				t.Error("a gte gate is a target, not a limit")
			}
		})
	}
}

func TestPlanService_DurationLimitIsABudget(t *testing.T) {
	f := newPlanFixture(t)
	plan, err := f.plans.UpNext(f.ctx, f.owner)
	if err != nil {
		t.Fatalf("UpNext: %v", err)
	}
	// "at most 15 minutes of 7 ball", ringing when the budget is up.
	if _, err := f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
		Kind:    dbgen.PlanItemKindTrick,
		TrickID: &f.trick,
		Alarm:   true,
		Bar: &Bar{
			Metric: dbgen.MetricDuration, Stat: dbgen.CriterionStatTotal,
			Comparator: dbgen.ComparatorLte, Target: 900,
		},
	}); err != nil {
		t.Fatalf("AddEntry: %v", err)
	}
	started, err := f.plans.Start(f.ctx, f.owner, plan.ID, time.Now())
	if err != nil {
		t.Fatalf("Start: %v", err)
	}

	// The point of the target/limit split: a budget is respected from
	// the start, and respecting it must not tick the entry off.
	v := f.entry(plan.ID)
	if !v.Progress.Met || v.Done {
		t.Errorf("an untouched limit = %+v, want met but not done", v.Progress)
	}
	if v.RingsAt == nil || *v.RingsAt != 900 {
		t.Errorf("RingsAt = %v, want the 900 second budget", v.RingsAt)
	}

	f.log(started.ID, dbgen.MetricDuration, 1, 300)
	if v := f.entry(plan.ID); !v.Progress.Met || v.Progress.Remaining != 600 {
		t.Errorf("five minutes in = %+v, want 600 seconds left", v.Progress)
	}

	f.log(started.ID, dbgen.MetricDuration, 1, 700)
	v = f.entry(plan.ID)
	if v.Progress.Met || !v.Progress.Breached {
		t.Errorf("over budget = %+v, want breached", v.Progress)
	}
	if v.Done {
		t.Error("a breached limit is over, not achieved")
	}
	if v.Progress.Remaining != 0 {
		t.Errorf("remaining = %v, want no budget left", v.Progress.Remaining)
	}
}

func TestPlanService_OverrideBeatsTheTricksCriterion(t *testing.T) {
	f := newPlanFixture(t)
	// The trick's baseline: 50 catches in a run.
	if _, err := f.criteria.Set(f.ctx, f.owner, newTestUUID(t), f.trick, Bar{
		Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatBest,
		Comparator: dbgen.ComparatorGte, Target: 50,
	}); err != nil {
		t.Fatalf("Set criterion: %v", err)
	}
	plan, err := f.plans.UpNext(f.ctx, f.owner)
	if err != nil {
		t.Fatalf("UpNext: %v", err)
	}
	item, err := f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &f.trick,
	})
	if err != nil {
		t.Fatalf("AddEntry: %v", err)
	}
	started, err := f.plans.Start(f.ctx, f.owner, plan.ID, time.Now())
	if err != nil {
		t.Fatalf("Start: %v", err)
	}

	// With no override, the entry inherits the trick's bar.
	v := f.entry(plan.ID)
	if v.Bar == nil || v.FromOverride || v.Bar.Target != 50 {
		t.Fatalf("inherited bar = %+v (override=%v), want the trick's 50", v.Bar, v.FromOverride)
	}
	f.log(started.ID, dbgen.MetricCatches, 1, 20)
	if f.entry(plan.ID).Done {
		t.Error("20 catches should not meet a bar of 50")
	}

	// An easy warmup bar on this entry: 20 is enough here.
	if _, err := f.plans.UpdateEntry(f.ctx, f.owner, item.ID, nil, &Bar{
		Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatBest,
		Comparator: dbgen.ComparatorGte, Target: 20,
	}, false); err != nil {
		t.Fatalf("UpdateEntry: %v", err)
	}
	v = f.entry(plan.ID)
	if !v.FromOverride || !v.Done {
		t.Errorf("with a warmup override = %+v (override=%v), want done", v.Progress, v.FromOverride)
	}
}

func TestPlanService_RejectsAnAlarmWithoutADurationGate(t *testing.T) {
	f := newPlanFixture(t)
	plan, err := f.plans.UpNext(f.ctx, f.owner)
	if err != nil {
		t.Fatalf("UpNext: %v", err)
	}
	_, err = f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &f.trick, Alarm: true,
		Bar: &Bar{
			Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatCount,
			Comparator: dbgen.ComparatorGte, Target: 10,
		},
	})
	if !errors.Is(err, ErrInvalidPlanItem) {
		t.Errorf("err = %v, want ErrInvalidPlanItem: nothing predicts the tenth catch from the clock", err)
	}
}

func TestPlanService_EntriesAreOrderedAndMovable(t *testing.T) {
	f := newPlanFixture(t)
	plan, err := f.plans.UpNext(f.ctx, f.owner)
	if err != nil {
		t.Fatalf("UpNext: %v", err)
	}
	var ids []pgtype.UUID
	for _, text := range []string{"stretch", "warm up", "cool down"} {
		item, err := f.plans.AddEntry(f.ctx, f.owner, plan.ID, newTestUUID(t), PlanEntry{
			Kind: dbgen.PlanItemKindNote, Note: &text,
		})
		if err != nil {
			t.Fatalf("AddEntry %q: %v", text, err)
		}
		ids = append(ids, item.ID)
	}
	order := func() []pgtype.UUID {
		views, err := f.plans.Entries(f.ctx, f.owner, plan.ID)
		if err != nil {
			t.Fatalf("Entries: %v", err)
		}
		out := make([]pgtype.UUID, len(views))
		for i, v := range views {
			out[i] = v.Item.ID
		}
		return out
	}
	if got := order(); got[0] != ids[0] || got[2] != ids[2] {
		t.Fatalf("entries should come back in the order they were appended, got %v", got)
	}
	// Move the last entry to the front.
	if _, err := f.plans.MoveEntry(f.ctx, f.owner, ids[2], nil, &ids[0]); err != nil {
		t.Fatalf("MoveEntry: %v", err)
	}
	if got := order(); got[0] != ids[2] {
		t.Errorf("after the move the cool down should be first, got %v", got)
	}
}

func TestPlanService_PlansStayOutOfTheSessionHistory(t *testing.T) {
	f := newPlanFixture(t)
	sessions := NewPracticeSessionService(f.plans.db, f.plans.q)
	plan, err := f.plans.UpNext(f.ctx, f.owner)
	if err != nil {
		t.Fatalf("UpNext: %v", err)
	}
	list, err := sessions.List(f.ctx, f.owner)
	if err != nil {
		t.Fatalf("List sessions: %v", err)
	}
	for _, s := range list {
		if s.ID == plan.ID {
			t.Fatal("a plan should not appear in the session history until it starts")
		}
	}
	if _, err := f.plans.Start(f.ctx, f.owner, plan.ID, time.Now()); err != nil {
		t.Fatalf("Start: %v", err)
	}
	list, err = sessions.List(f.ctx, f.owner)
	if err != nil {
		t.Fatalf("List sessions: %v", err)
	}
	var found bool
	for _, s := range list {
		found = found || s.ID == plan.ID
	}
	if !found {
		t.Error("a started plan should appear in the session history")
	}
}

func TestPlanService_PlansAreNotReachableAsSessions(t *testing.T) {
	f := newPlanFixture(t)
	sessions := NewPracticeSessionService(f.plans.db, f.plans.q)
	plan, err := f.plans.UpNext(f.ctx, f.owner)
	if err != nil {
		t.Fatalf("UpNext: %v", err)
	}
	// started_at is NULL on a plan, so rendering one as a session would
	// show the zero date. The session endpoints do not serve plans.
	if _, err := sessions.Get(f.ctx, f.owner, plan.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("Get a plan as a session = %v, want ErrNotFound", err)
	}
	if _, err := sessions.End(f.ctx, f.owner, plan.ID, time.Now()); !errors.Is(err, ErrNotFound) {
		t.Errorf("End a plan = %v, want ErrNotFound", err)
	}
	started, err := f.plans.Start(f.ctx, f.owner, plan.ID, time.Now())
	if err != nil {
		t.Fatalf("Start: %v", err)
	}
	if _, err := sessions.Get(f.ctx, f.owner, started.ID); err != nil {
		t.Errorf("Get a started plan = %v, want it to be an ordinary session now", err)
	}
}

// Where and what a session is meant to be are set when it is planned, so
// they stay editable while it is still a plan -- and each field is saved
// from its own input, so writing one must leave the other alone.
func TestPlanService_PlanDetailsStayEditable(t *testing.T) {
	f := newPlanFixture(t)
	sessions := NewPracticeSessionService(f.plans.db, f.plans.q)
	plan, err := f.plans.UpNext(f.ctx, f.owner)
	if err != nil {
		t.Fatalf("UpNext: %v", err)
	}

	gym := "the gym"
	withLocation, err := sessions.UpdateDetails(f.ctx, f.owner, plan.ID, &gym, nil)
	if err != nil {
		t.Fatalf("set a plan's location: %v", err)
	}
	if withLocation.Location.String != gym {
		t.Errorf("location = %q, want %q", withLocation.Location.String, gym)
	}

	warmups := "five minutes of warmups first"
	withNote, err := sessions.UpdateDetails(f.ctx, f.owner, plan.ID, nil, &warmups)
	if err != nil {
		t.Fatalf("set a plan's note: %v", err)
	}
	if withNote.Note.String != warmups {
		t.Errorf("note = %q, want %q", withNote.Note.String, warmups)
	}
	if withNote.Location.String != gym {
		t.Errorf("location = %q after saving only the note, want the %q it was set to", withNote.Location.String, gym)
	}

	empty := ""
	cleared, err := sessions.UpdateDetails(f.ctx, f.owner, plan.ID, &empty, nil)
	if err != nil {
		t.Fatalf("clear a plan's location: %v", err)
	}
	if cleared.Location.Valid {
		t.Errorf("location = %q, want an empty one to clear it", cleared.Location.String)
	}
	if cleared.Note.String != warmups {
		t.Error("clearing the location took the note with it")
	}
}
