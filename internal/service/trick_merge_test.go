package service

import (
	"context"
	"slices"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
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
		got := CanonicalNotation(in)
		assert.Equal(t, want, got, "CanonicalNotation(%q) = %q, want %q", in, got, want)
	}
}

func TestTrickService_SamePatternAndDuplicates(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	tricks := NewTrickService(q, pool)
	owner := createTestUser(t, q)

	// A new trick gets the canonical rotation.
	created, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "1663"})
	require.NoError(t, err, "create")
	view, _ := tricks.View(ctx, created)
	assert.Equal(t, "6631", view.Siteswap)
	// So does an edit, so both tricks share the pattern's row.
	name := "PLZ 1663"
	old, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: &name})
	require.NoError(t, err, "create named")
	old = must.OK(tricks.Update(ctx, owner.ID, old.ID, TrickFields{Name: &name, Siteswap: "3166"}))(t, "update")
	must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "531"}))(t, "create 531")

	same, err := tricks.SamePattern(ctx, owner.ID, "6316")
	require.NoError(t, err)
	require.Len(t, same, 2, "SamePattern(6316) = %v, %v; want the siteswap-only trick, then the named one", ids(same), err)
	require.Equal(t, created.ID, same[0].ID, "SamePattern(6316) = %v, %v; want the siteswap-only trick, then the named one", ids(same), err)
	require.Equal(t, old.ID, same[1].ID, "SamePattern(6316) = %v, %v; want the siteswap-only trick, then the named one", ids(same), err)
	assert.Equal(t, created.SiteswapID, old.SiteswapID)
	for _, rotation := range []string{"3166", "6316"} {
		found, err := tricks.FindForSiteswap(ctx, owner.ID, rotation)
		require.NoError(t, err)
		assert.Equal(t, created.ID, found.ID, "FindForSiteswap(%s) = %v, %v; want the siteswap-only trick", rotation, found.ID, err)
	}

	dups, err := tricks.Duplicates(ctx, owner.ID)
	require.NoError(t, err)
	require.Len(t, dups, 1, "Duplicates = %+v, %v; want one group of two for 6631", dups, err)
	require.Equal(t, "6631", dups[0].Pattern, "Duplicates = %+v, %v; want one group of two for 6631", dups, err)
	require.Len(t, dups[0].Tricks, 2, "Duplicates = %+v, %v; want one group of two for 6631", dups, err)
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
	sessions := NewPracticeSessionService(pool, q)
	logs := NewPracticeLogService(q)
	goals := NewGoalService(q)
	tags := NewTagService(q)
	lists := NewListService(q, pool)
	owner := createTestUser(t, q)
	other := createTestUser(t, q)

	target, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "6631"})
	require.NoError(t, err, "create target")
	sourceName := "PLZ 1663"
	source, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: &sourceName})
	require.NoError(t, err, "create source")

	// Logs: one session with a summary on the target and two observations
	// on the source (these can't sit side by side), and a source-only log.
	session, err := sessions.Create(ctx, owner.ID, newTestUUID(t), time.Now().Add(-time.Hour), nil, nil)
	require.NoError(t, err, "session")
	f := func(v float64) *float64 { return &v }
	logOn := func(trick pgtype.UUID, session pgtype.UUID, grain dbgen.Grain, attempts int32, sum, maxV, minV float64) dbgen.PracticeLog {
		l := must.OK(logs.Create(ctx, owner.ID, CreateLogParams{
			ID: newTestUUID(t), SessionID: session, TrickID: trick, Metric: dbgen.MetricCatches, Grain: grain,
			Attempts: attempts, SumValue: f(sum), MaxValue: f(maxV), MinValue: f(minV), PerformedAt: time.Now().Add(-30 * time.Minute),
		}))(t, "log")
		return l
	}
	summary := logOn(target.ID, session.ID, dbgen.GrainSummary, 3, 30, 15, 5)
	logOn(source.ID, session.ID, dbgen.GrainObservation, 1, 20, 20, 20)
	logOn(source.ID, session.ID, dbgen.GrainObservation, 1, 2, 2, 2)
	lone := logOn(source.ID, pgtype.UUID{}, dbgen.GrainSummary, 4, 40, 12, 8)

	// Goals: an equal one on each (the source's achieved and on a list),
	// and one only the source has.
	catches := &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Target: 8}
	must.OK(goals.Create(ctx, owner.ID, CreateGoalParams{ID: newTestUUID(t), TrickID: target.ID, Target: catches}))(t, "goal")
	achieved, err := goals.Create(ctx, owner.ID, CreateGoalParams{ID: newTestUUID(t), TrickID: source.ID, Target: catches})
	require.NoError(t, err, "goal")
	must.OK(goals.MarkAchieved(ctx, owner.ID, achieved.ID, time.Now()))(t, "achieve")
	text := "PLZ Challenge 1663"
	custom, err := goals.Create(ctx, owner.ID, CreateGoalParams{ID: newTestUUID(t), TrickID: source.ID, Description: &text})
	require.NoError(t, err, "custom goal")
	challenge, err := lists.Create(ctx, owner.ID, newTestUUID(t), ListFields{
		Name: "challenge", Visibility: dbgen.ListVisibilityPrivate,
	})
	require.NoError(t, err, "goal list")
	require.NoError(t, lists.AddGoal(ctx, owner.ID, challenge.ID, achieved.ID), "add goal")

	// Tags, list places, notes.
	tag, err := tags.Create(ctx, owner.ID, newTestUUID(t), "plz", nil)
	require.NoError(t, err, "tag")
	require.NoError(t, tags.AssignToTrick(ctx, source.ID, tag.ID, owner.ID), "assign tag")
	list, err := lists.Create(ctx, owner.ID, newTestUUID(t), ListFields{Name: "list", Visibility: dbgen.ListVisibilityPrivate})
	require.NoError(t, err, "list")
	require.NoError(t, lists.AddTrick(ctx, owner.ID, list.ID, source.ID), "add to list")
	noteA, noteB, five := "rhythm is key", "juggled it in Grandvaux", int16(5)
	must.OK(tricks.SetNote(ctx, owner.ID, target.ID, &noteA, nil))(t, "note")
	must.OK(tricks.SetNote(ctx, owner.ID, source.ID, &noteB, &five))(t, "note")

	// Only the owner merges, only their own tricks, never a trick into itself.
	_, err = tricks.Merge(ctx, other.ID, target.ID, []pgtype.UUID{source.ID}, TrickFields{Siteswap: "6631"})
	require.Error(t, err, "someone else merged the owner's tricks")
	_, err = tricks.Merge(ctx, owner.ID, target.ID, []pgtype.UUID{target.ID}, TrickFields{Siteswap: "6631"})
	require.ErrorIs(t, err, ErrInvalidMerge)

	merged, err := tricks.Merge(ctx, owner.ID, target.ID, []pgtype.UUID{source.ID}, TrickFields{Name: &sourceName, Siteswap: "6631"})
	require.NoError(t, err, "Merge")
	assert.Equal(t, sourceName, merged.Name.String)
	_, err = tricks.Get(ctx, owner.ID, source.ID)
	require.ErrorIs(t, err, ErrNotFound)

	live, err := q.ListLiveLogsOfTricks(ctx, []pgtype.UUID{target.ID, source.ID})
	require.NoError(t, err, "logs")
	require.Len(t, live, 2)
	for _, l := range live {
		assert.Equal(t, target.ID, l.TrickID, "log %v still on the source", l.ID)
		switch l.ID {
		case summary.ID:
			assert.EqualValues(t, 5, l.Attempts)
			assert.InDelta(t, 52, *numericToFloat64(l.SumValue), 1e-9)
			assert.InDelta(t, 20, *numericToFloat64(l.MaxValue), 1e-9)
			assert.InDelta(t, 2, *numericToFloat64(l.MinValue), 1e-9)
		case lone.ID:
		default:
			t.Errorf("unexpected live log %+v", l)
		}
	}

	all, err := goals.ListByTrick(ctx, owner.ID, target.ID)
	require.NoError(t, err, "goals")
	var kept []pgtype.UUID
	for _, g := range all {
		kept = append(kept, g.ID)
	}
	assert.Len(t, all, 2, "goals after merge = %v, want the achieved catches goal and the custom one", kept)
	assert.True(t, slices.Contains(kept, achieved.ID))
	assert.True(t, slices.Contains(kept, custom.ID))
	view, err := lists.GetReadable(ctx, owner.ID, challenge.ID)
	require.NoError(t, err)
	assert.Len(t, view.Goals, 1, "list goals = %+v, %v; want the kept goal", view.Goals, err)
	assert.Equal(t, achieved.ID, view.Goals[0].ID, "list goals = %+v, %v; want the kept goal", view.Goals, err)

	tagged, _ := tags.ListForTrick(ctx, target.ID, owner.ID)
	assert.Len(t, tagged, 1)
	assert.Equal(t, tag.ID, tagged[0].ID)
	items, err := q.ListTrickListItems(ctx, list.ID)
	require.NoError(t, err)
	assert.Len(t, items, 1, "list items = %+v, %v; want the target in the source's place", items, err)
	assert.Equal(t, target.ID, items[0].TrickID, "list items = %+v, %v; want the target in the source's place", items, err)
	note, err := tricks.GetNote(ctx, owner.ID, target.ID)
	require.NoError(t, err)
	assert.Equal(t, noteA+"\n\n"+noteB, note.Note.String, "note = %q (difficulty %d), %v; want both notes and the source's rating", note.Note.String, note.Difficulty.Int16, err)
	assert.EqualValues(t, 5, note.Difficulty.Int16, "note = %q (difficulty %d), %v; want both notes and the source's rating", note.Note.String, note.Difficulty.Int16, err)
}
