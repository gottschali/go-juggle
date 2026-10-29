package service

import (
	"context"
	"errors"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

func TestCanonicalNotation(t *testing.T) {
	for in, want := range map[string]string{
		"1663":   "6631",
		" 3166 ": "6631",
		"6631":   "6631",
		"144":    "441",
		"(4,4)":  "(4,4)",
		"531531": "531",
		"bogus":  "bogus",
		"":       "",
		// sync: the mirror is the same pattern, written with an asterisk
		"(2x,4)(4,2x)": "(4,2x)*",
		"(4,6x)*":      "(6x,4)*",
		"[34]3":        "[43]3",
	} {
		if got := CanonicalNotation(in); got != want {
			t.Errorf("CanonicalNotation(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestTrickService_SamePatternAndDuplicates(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	tricks := NewTrickService(q, pool)
	owner := createTestUser(t, q)

	// A new trick gets the canonical rotation.
	created, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "1663"})
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if view, _ := tricks.View(ctx, created); view.Siteswap != "6631" {
		t.Errorf("new trick's siteswap = %q, want 6631", view.Siteswap)
	}
	// So does an edit, so both tricks share the pattern's row.
	name := "PLZ 1663"
	old, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: &name})
	if err != nil {
		t.Fatalf("create named: %v", err)
	}
	if old, err = tricks.Update(ctx, owner.ID, old.ID, TrickFields{Name: &name, Siteswap: "3166"}); err != nil {
		t.Fatalf("update: %v", err)
	}
	if _, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "531"}); err != nil {
		t.Fatalf("create 531: %v", err)
	}

	same, err := tricks.SamePattern(ctx, owner.ID, "6316")
	if err != nil || len(same) != 2 || same[0].ID != created.ID || same[1].ID != old.ID {
		t.Fatalf("SamePattern(6316) = %v, %v; want the siteswap-only trick, then the named one", ids(same), err)
	}
	if old.SiteswapID != created.SiteswapID {
		t.Errorf("edited trick's siteswap row = %v, want the canonical one, %v", old.SiteswapID, created.SiteswapID)
	}
	for _, rotation := range []string{"3166", "6316"} {
		if found, err := tricks.FindForSiteswap(ctx, owner.ID, rotation); err != nil || found.ID != created.ID {
			t.Errorf("FindForSiteswap(%s) = %v, %v; want the siteswap-only trick", rotation, found.ID, err)
		}
	}

	dups, err := tricks.Duplicates(ctx, owner.ID)
	if err != nil || len(dups) != 1 || dups[0].Pattern != "6631" || len(dups[0].Tricks) != 2 {
		t.Fatalf("Duplicates = %+v, %v; want one group of two for 6631", dups, err)
	}
}

func ids(tricks []dbgen.Trick) []pgtype.UUID {
	out := make([]pgtype.UUID, len(tricks))
	for i, t := range tricks {
		out[i] = t.ID
	}
	return out
}

func TestTrickService_Merge(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	tricks := NewTrickService(q, pool)
	sessions := NewPracticeSessionService(q)
	logs := NewPracticeLogService(q)
	goals := NewGoalService(q)
	tags := NewTagService(q)
	lists := NewListService(q, pool)
	owner := createTestUser(t, q)
	other := createTestUser(t, q)

	target, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "6631"})
	if err != nil {
		t.Fatalf("create target: %v", err)
	}
	sourceName := "PLZ 1663"
	source, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: &sourceName})
	if err != nil {
		t.Fatalf("create source: %v", err)
	}

	// Logs: one session with a summary on the target and two observations
	// on the source (these can't sit side by side), and a source-only log.
	session, err := sessions.Create(ctx, owner.ID, newTestUUID(t), time.Now().Add(-time.Hour), nil, nil)
	if err != nil {
		t.Fatalf("session: %v", err)
	}
	f := func(v float64) *float64 { return &v }
	logOn := func(trick pgtype.UUID, session pgtype.UUID, grain dbgen.Grain, attempts int32, sum, maxV, minV float64) dbgen.PracticeLog {
		l, err := logs.Create(ctx, owner.ID, CreateLogParams{
			ID: newTestUUID(t), SessionID: session, TrickID: trick, Metric: dbgen.MetricCatches, Grain: grain,
			Attempts: attempts, SumValue: f(sum), MaxValue: f(maxV), MinValue: f(minV), PerformedAt: time.Now().Add(-30 * time.Minute),
		})
		if err != nil {
			t.Fatalf("log: %v", err)
		}
		return l
	}
	summary := logOn(target.ID, session.ID, dbgen.GrainSummary, 3, 30, 15, 5)
	logOn(source.ID, session.ID, dbgen.GrainObservation, 1, 20, 20, 20)
	logOn(source.ID, session.ID, dbgen.GrainObservation, 1, 2, 2, 2)
	lone := logOn(source.ID, pgtype.UUID{}, dbgen.GrainSummary, 4, 40, 12, 8)

	// Goals: an equal one on each (the source's achieved and on a list),
	// and one only the source has.
	catches := &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Target: 8}
	if _, err := goals.Create(ctx, owner.ID, CreateGoalParams{ID: newTestUUID(t), TrickID: target.ID, Target: catches}); err != nil {
		t.Fatalf("goal: %v", err)
	}
	achieved, err := goals.Create(ctx, owner.ID, CreateGoalParams{ID: newTestUUID(t), TrickID: source.ID, Target: catches})
	if err != nil {
		t.Fatalf("goal: %v", err)
	}
	if _, err := goals.MarkAchieved(ctx, owner.ID, achieved.ID, time.Now()); err != nil {
		t.Fatalf("achieve: %v", err)
	}
	text := "PLZ Challenge 1663"
	custom, err := goals.Create(ctx, owner.ID, CreateGoalParams{ID: newTestUUID(t), TrickID: source.ID, Description: &text})
	if err != nil {
		t.Fatalf("custom goal: %v", err)
	}
	challenge, err := lists.Create(ctx, owner.ID, newTestUUID(t), ListFields{
		Name: "challenge", Visibility: dbgen.ListVisibilityPrivate,
	})
	if err != nil {
		t.Fatalf("goal list: %v", err)
	}
	if err := lists.AddGoal(ctx, owner.ID, challenge.ID, achieved.ID); err != nil {
		t.Fatalf("add goal: %v", err)
	}

	// Tags, list places, notes.
	tag, err := tags.Create(ctx, owner.ID, newTestUUID(t), "plz", nil)
	if err != nil {
		t.Fatalf("tag: %v", err)
	}
	if err := tags.AssignToTrick(ctx, source.ID, tag.ID, owner.ID); err != nil {
		t.Fatalf("assign tag: %v", err)
	}
	list, err := lists.Create(ctx, owner.ID, newTestUUID(t), ListFields{Name: "list", Visibility: dbgen.ListVisibilityPrivate})
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if err := lists.AddTrick(ctx, owner.ID, list.ID, source.ID); err != nil {
		t.Fatalf("add to list: %v", err)
	}
	noteA, noteB, five := "rhythm is key", "juggled it in Grandvaux", int16(5)
	if _, err := tricks.SetNote(ctx, owner.ID, target.ID, &noteA, nil); err != nil {
		t.Fatalf("note: %v", err)
	}
	if _, err := tricks.SetNote(ctx, owner.ID, source.ID, &noteB, &five); err != nil {
		t.Fatalf("note: %v", err)
	}

	// Only the owner merges, only their own tricks, never a trick into itself.
	if _, err := tricks.Merge(ctx, other.ID, target.ID, []pgtype.UUID{source.ID}, TrickFields{Siteswap: "6631"}); err == nil {
		t.Error("someone else merged the owner's tricks")
	}
	if _, err := tricks.Merge(ctx, owner.ID, target.ID, []pgtype.UUID{target.ID}, TrickFields{Siteswap: "6631"}); !errors.Is(err, ErrInvalidMerge) {
		t.Errorf("merge into itself: err = %v, want ErrInvalidMerge", err)
	}

	merged, err := tricks.Merge(ctx, owner.ID, target.ID, []pgtype.UUID{source.ID}, TrickFields{Name: &sourceName, Siteswap: "6631"})
	if err != nil {
		t.Fatalf("Merge: %v", err)
	}
	if merged.Name.String != sourceName {
		t.Errorf("merged name = %q, want the source's %q", merged.Name.String, sourceName)
	}
	if _, err := tricks.Get(ctx, owner.ID, source.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("source after merge: err = %v, want ErrNotFound", err)
	}

	live, err := q.ListLiveLogsOfTricks(ctx, []pgtype.UUID{target.ID, source.ID})
	if err != nil {
		t.Fatalf("logs: %v", err)
	}
	if len(live) != 2 {
		t.Fatalf("live logs = %d, want 2 (the folded summary and the lone one)", len(live))
	}
	for _, l := range live {
		if l.TrickID != target.ID {
			t.Errorf("log %v still on the source", l.ID)
		}
		switch l.ID {
		case summary.ID:
			if l.Attempts != 5 || *numericToFloat64(l.SumValue) != 52 || *numericToFloat64(l.MaxValue) != 20 || *numericToFloat64(l.MinValue) != 2 {
				t.Errorf("folded summary = %d attempts, sum %v, max %v, min %v; want 5, 52, 20, 2",
					l.Attempts, *numericToFloat64(l.SumValue), *numericToFloat64(l.MaxValue), *numericToFloat64(l.MinValue))
			}
		case lone.ID:
		default:
			t.Errorf("unexpected live log %+v", l)
		}
	}

	all, err := goals.ListByTrick(ctx, owner.ID, target.ID)
	if err != nil {
		t.Fatalf("goals: %v", err)
	}
	var kept []pgtype.UUID
	for _, g := range all {
		kept = append(kept, g.ID)
	}
	if len(all) != 2 || !containsUUID(kept, achieved.ID) || !containsUUID(kept, custom.ID) {
		t.Errorf("goals after merge = %v, want the achieved catches goal and the custom one", kept)
	}
	view, err := lists.GetReadable(ctx, owner.ID, challenge.ID)
	if err != nil || len(view.Goals) != 1 || view.Goals[0].ID != achieved.ID {
		t.Errorf("list goals = %+v, %v; want the kept goal", view.Goals, err)
	}

	if tagged, _ := tags.ListForTrick(ctx, target.ID, owner.ID); len(tagged) != 1 || tagged[0].ID != tag.ID {
		t.Errorf("target's tags = %+v, want the source's tag", tagged)
	}
	items, err := q.ListTrickListItems(ctx, list.ID)
	if err != nil || len(items) != 1 || items[0].TrickID != target.ID {
		t.Errorf("list items = %+v, %v; want the target in the source's place", items, err)
	}
	note, err := tricks.GetNote(ctx, owner.ID, target.ID)
	if err != nil || note.Note.String != noteA+"\n\n"+noteB || note.Difficulty.Int16 != 5 {
		t.Errorf("note = %q (difficulty %d), %v; want both notes and the source's rating", note.Note.String, note.Difficulty.Int16, err)
	}
}

func containsUUID(list []pgtype.UUID, id pgtype.UUID) bool {
	for _, x := range list {
		if x == id {
			return true
		}
	}
	return false
}
