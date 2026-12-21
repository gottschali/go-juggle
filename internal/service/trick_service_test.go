package service

import (
	"context"
	"reflect"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"
)

func TestTrickService_OwnershipEnforced(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()

	owner := createTestUser(t, q)
	other := createTestUser(t, q)

	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("cascade"))
	require.NoError(t, err, "Create")

	// other can't even read the trick, so it doesn't exist as far as
	// they're concerned. (A non-owner who can read it gets ErrForbidden;
	// see TestTrickService_ReadableThroughPublicList.)
	_, err = tricks.Rename(ctx, other.ID, trick.ID, "hijacked")
	require.ErrorIs(t, err, ErrNotFound)
	err = tricks.Delete(ctx, other.ID, trick.ID)
	require.ErrorIs(t, err, ErrNotFound)

	unknown := newTestUUID(t)
	_, err = tricks.Rename(ctx, owner.ID, unknown, "whatever")
	require.ErrorIs(t, err, ErrNotFound)

	// The owner's own writes should still succeed after the rejected ones.
	newName := "reverse-cascade"
	renamed, err := tricks.Rename(ctx, owner.ID, trick.ID, newName)
	require.NoError(t, err, "Rename by the owner")
	assert.True(t, renamed.Name.Valid, "Rename did not stick: got %+v, want %q", renamed.Name, newName)
	assert.Equal(t, newName, renamed.Name.String)
	require.NoError(t, tricks.Delete(ctx, owner.ID, trick.ID), "Delete by the owner")

	list := must.OK(tricks.List(ctx, owner.ID))(t, "List")
	for _, tr := range list {
		assert.NotEqual(t, trick.ID, tr.ID, "deleted trick still appears in List")
	}
}

// shareOnList puts trick on a fresh list of owner's with the given
// visibility, which is what makes a trick readable by others.
func shareOnList(t *testing.T, lists *ListService, owner, trick pgtype.UUID, visibility dbgen.ListVisibility) dbgen.TrickList {
	t.Helper()
	ctx := context.Background()
	list, err := lists.Create(ctx, owner, newTestUUID(t), ListFields{Name: "list", Visibility: visibility})
	require.NoError(t, err, "create list")
	require.NoError(t, lists.AddTrick(ctx, owner, list.ID, trick), "add trick to list")
	return list
}

func TestTrickService_ReadableThroughPublicList(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	lists := NewListService(q, pool)
	ctx := context.Background()

	owner := createTestUser(t, q)
	reader := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("mills-mess"))
	require.NoError(t, err, "Create")

	_, err = tricks.GetReadable(ctx, reader.ID, trick.ID)
	require.ErrorIs(t, err, ErrNotFound)

	// A private list grants no one else access.
	private := shareOnList(t, lists, owner.ID, trick.ID, dbgen.ListVisibilityPrivate)
	_, err = tricks.GetReadable(ctx, reader.ID, trick.ID)
	require.ErrorIs(t, err, ErrNotFound)

	public := shareOnList(t, lists, owner.ID, trick.ID, dbgen.ListVisibilityPublic)
	shared := must.OK(tricks.GetReadable(ctx, pgtype.UUID{}, trick.ID))(t, "signed out via a public list")
	assert.Equal(t, owner.ID, shared.OwnerID)
	assert.Equal(t, dbgen.TrickVisibilityPrivate, shared.Visibility)
	assert.Empty(t, must.OK(tricks.CommunityCatalog(ctx, reader.ID, CommunityCatalogParams{Search: "mills-mess"}))(t))

	// Reading doesn't grant writing.
	_, err = tricks.Rename(ctx, reader.ID, trick.ID, "hijacked")
	require.ErrorIs(t, err, ErrForbidden)
	_, err = tricks.AddLink(ctx, reader.ID, trick.ID, newTestUUID(t), dbgen.LinkKindSource, "https://example.com", nil, nil)
	require.ErrorIs(t, err, ErrForbidden)

	// Access goes away with the list.
	visibility := dbgen.ListVisibilityPrivate
	must.OK(lists.Update(ctx, owner.ID, public.ID, ListPatch{Visibility: &visibility}))(t, "make the public list private")
	_, err = tricks.GetReadable(ctx, reader.ID, trick.ID)
	require.ErrorIs(t, err, ErrNotFound)
	_ = private
}

func TestTrickService_ListReadableMatchesGetReadable(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	lists := NewListService(q, pool)
	ctx := context.Background()

	owner := createTestUser(t, q)
	reader := createTestUser(t, q)
	own, err := tricks.Create(ctx, reader.ID, newTestUUID(t), named("own"))
	require.NoError(t, err, "Create own")
	shared, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("shared"))
	require.NoError(t, err, "Create shared")
	hidden, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("hidden"))
	require.NoError(t, err, "Create hidden")
	shareOnList(t, lists, owner.ID, shared.ID, dbgen.ListVisibilityPublic)
	shareOnList(t, lists, owner.ID, hidden.ID, dbgen.ListVisibilityPrivate)

	readable := must.OK(tricks.ListReadable(ctx, reader.ID))(t, "ListReadable")
	got := map[pgtype.UUID]bool{}
	for _, tr := range readable {
		got[tr.ID] = true
	}
	assert.True(t, got[own.ID], "ListReadable is missing the reader's own trick or the publicly listed one")
	assert.True(t, got[shared.ID], "ListReadable is missing the reader's own trick or the publicly listed one")
	if got[hidden.ID] {
		t.Errorf("ListReadable includes a trick only on another user's private list")
	}
}

func TestTrickService_NamesAreScopedToOwner(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()

	name := "cascade"
	a, b := createTestUser(t, q), createTestUser(t, q)
	_, err := tricks.Create(ctx, a.ID, newTestUUID(t), named(name))
	require.NoError(t, err, "first user's trick")
	must.OK(tricks.Create(ctx, b.ID, newTestUUID(t), named(name)))(t, "second user's trick with the same name")
	_, err = tricks.Create(ctx, a.ID, newTestUUID(t), named(name))
	assert.Error(t, err, "the same user reusing a live trick name should fail")
}

func TestTrickService_UpdateMetadata(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()

	owner := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("box"))
	require.NoError(t, err, "Create")

	name, desc := "box", "Columns, sideways."
	difficulty, props := int16(6), int16(3)
	updated, err := tricks.Update(ctx, owner.ID, trick.ID, TrickFields{
		Name: &name, Siteswap: "(4,2x)(2x,4)", Description: &desc, Difficulty: &difficulty, NumProps: &props,
	})
	require.NoError(t, err, "Update")
	view, err := tricks.View(ctx, updated)
	require.NoError(t, err, "View")
	assert.Equal(t, "(4,2x)*", view.Siteswap)
	assert.Equal(t, desc, view.Description.String)
	assert.EqualValues(t, 6, view.Difficulty.Int16)
	assert.EqualValues(t, 3, view.NumProps.Int16)

	_, err = tricks.Update(ctx, owner.ID, trick.ID, TrickFields{Name: &name, Siteswap: "not a siteswap"})
	require.ErrorIs(t, err, ErrInvalidSiteswap)

	// Clearing the siteswap leaves a name-only trick.
	cleared := must.OK(tricks.Update(ctx, owner.ID, trick.ID, TrickFields{Name: &name}))(t, "Update clearing fields")
	assert.False(t, cleared.SiteswapID.Valid)
	assert.False(t, cleared.Description.Valid)
	assert.False(t, cleared.Difficulty.Valid)
}

func TestTrickService_ForkOwnTrickPicksAFreeName(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)

	name := "half-shower"
	src, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: &name, Siteswap: "3"})
	require.NoError(t, err, "Create")
	for _, want := range []string{name + " (copy)", name + " (copy 2)"} {
		fork := must.OK(tricks.Fork(ctx, owner.ID, src.ID, newTestUUID(t)))(t, "Fork")
		assert.Equal(t, want, fork.Name.String, "copy = %q (siteswap %v), want %q with the original's siteswap", fork.Name.String, fork.SiteswapID, want)
		assert.Equal(t, src.SiteswapID, fork.SiteswapID, "copy = %q (siteswap %v), want %q with the original's siteswap", fork.Name.String, fork.SiteswapID, want)
	}

	// A nameless trick takes the free nameless slot if there is one, and
	// is named after its siteswap otherwise.
	bare, _, err := tricks.ForSiteswap(ctx, owner.ID, "531")
	require.NoError(t, err, "ForSiteswap")
	fork := must.OK(tricks.Fork(ctx, owner.ID, bare.ID, newTestUUID(t)))(t, "Fork nameless")
	assert.Equal(t, "531 (copy)", fork.Name.String)
}

func TestTrickService_ForkCopiesMetadataAndLinksButNotReferences(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	lists := NewListService(q, pool)
	ctx := context.Background()

	owner := createTestUser(t, q)
	forker := createTestUser(t, q)
	difficulty, props := int16(5), int16(3)
	src, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{
		Name: new("mills-mess"), Siteswap: "3", Difficulty: &difficulty,
		Description: new("Arms cross and uncross"), NumProps: &props,
	})
	require.NoError(t, err, "Create")
	src = must.OK(tricks.SetAnimation(ctx, owner.ID, src.ID, &TrickAnimation{Preset: new("millsmess")}))(t, "SetAnimation")
	prereq, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("reverse-cascade"))
	require.NoError(t, err, "Create prerequisite")
	must.OK(tricks.AddLink(ctx, owner.ID, src.ID, newTestUUID(t), dbgen.LinkKindMedia, "https://example.com/mills.gif", nil, nil))(t, "AddLink")
	must.OK(tricks.AddReference(ctx, owner.ID, src.ID, newTestUUID(t), prereq.ID, dbgen.RefKindPrerequisite))(t, "AddReference")

	_, err = tricks.Fork(ctx, forker.ID, src.ID, newTestUUID(t))
	require.ErrorIs(t, err, ErrNotFound)
	shareOnList(t, lists, owner.ID, src.ID, dbgen.ListVisibilityPublic)

	fork, err := tricks.Fork(ctx, forker.ID, src.ID, newTestUUID(t))
	require.NoError(t, err, "Fork")
	assert.Equal(t, forker.ID, fork.OwnerID, "Fork = %+v, want a copy of %+v owned by the forker", fork, src)
	assert.Equal(t, src.Name, fork.Name)
	srcV, forkV := reflect.ValueOf(src), reflect.ValueOf(fork)
	for name, copied := range forkColumns {
		if copied == "" {
			assert.Equal(t, srcV.FieldByName(name).Interface(), forkV.FieldByName(name).Interface(), "Fork copies %s", name)
		}
	}
	assert.NotNil(t, fork.Animation, "the source was given an animation to copy")
	links, err := tricks.ListLinks(ctx, forker.ID, fork.ID)
	require.NoError(t, err, "ListLinks")
	assert.Len(t, links, 1)
	assert.Equal(t, "https://example.com/mills.gif", links[0].Url)
	refs, err := tricks.ListReferences(ctx, forker.ID, fork.ID)
	require.NoError(t, err, "ListReferences")
	assert.Empty(t, refs)

	// The original's reference points at a trick the forker can't read,
	// so it's hidden from them even on the original.
	refs = must.OK(tricks.ListReferences(ctx, forker.ID, src.ID))(t, "ListReferences on the original")
	assert.Empty(t, refs)
	refs = must.OK(tricks.ListReferences(ctx, owner.ID, src.ID))(t, "ListReferences as the owner")
	assert.Len(t, refs, 1)
	assert.Equal(t, prereq.ID, refs[0].Target.ID)
	assert.Equal(t, dbgen.RefKindPrerequisite, refs[0].Kind)
	assert.False(t, refs[0].Incoming)
}

func TestTrickService_ReferencesShowOnBothTricks(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)

	mills, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("mills-mess"))
	require.NoError(t, err, "Create")
	reverse, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("reverse-cascade"))
	require.NoError(t, err, "Create")
	ref, err := tricks.AddReference(ctx, owner.ID, mills.ID, newTestUUID(t), reverse.ID, dbgen.RefKindPrerequisite)
	require.NoError(t, err, "AddReference")

	// The prerequisite sees it as a backlink.
	refs, err := tricks.ListReferences(ctx, owner.ID, reverse.ID)
	require.NoError(t, err, "ListReferences")
	require.Len(t, refs, 1)
	require.True(t, refs[0].Incoming)
	require.Equal(t, mills.ID, refs[0].Target.ID)
	require.Equal(t, dbgen.RefKindPrerequisite, refs[0].Kind)

	// Removing it (through the trick that holds it) removes both sides.
	require.NoError(t, tricks.RemoveReference(ctx, owner.ID, mills.ID, ref.ID), "RemoveReference")
	for _, id := range []pgtype.UUID{mills.ID, reverse.ID} {
		refs, err := tricks.ListReferences(ctx, owner.ID, id)
		require.NoError(t, err)
		assert.Empty(t, refs, "references after removal = %+v, %v; want none", refs, err)
	}
}

func TestTrickService_NotesArePrivate(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	lists := NewListService(q, pool)
	ctx := context.Background()

	owner := createTestUser(t, q)
	reader := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("shower"))
	require.NoError(t, err, "Create")
	shareOnList(t, lists, owner.ID, trick.ID, dbgen.ListVisibilityPublic)

	difficulty := int16(8)
	must.OK(tricks.SetNote(ctx, reader.ID, trick.ID, new("left hand is weak"), &difficulty))(t, "SetNote by a reader")
	mine, err := tricks.GetNote(ctx, reader.ID, trick.ID)
	require.NoError(t, err, "GetNote")
	assert.Equal(t, "left hand is weak", mine.Note.String)
	assert.EqualValues(t, 8, mine.Difficulty.Int16)
	theirs, err := tricks.GetNote(ctx, owner.ID, trick.ID)
	require.NoError(t, err, "GetNote as the owner")
	assert.False(t, theirs.Note.Valid)
	assert.False(t, theirs.Difficulty.Valid)
	// The trick's own difficulty is untouched.
	got, err := tricks.Get(ctx, owner.ID, trick.ID)
	require.NoError(t, err, "Get")
	assert.False(t, got.Difficulty.Valid)

	cleared := must.OK(tricks.SetNote(ctx, reader.ID, trick.ID, new("  "), nil))(t, "SetNote clearing")
	assert.False(t, cleared.Note.Valid)
	assert.False(t, cleared.Difficulty.Valid)
}

func TestTrickService_NeedsNameOrSiteswap(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)

	_, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: new("  ")})
	require.ErrorIs(t, err, ErrUnidentifiedTrick)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "97531"})
	require.NoError(t, err, "Create a siteswap-only trick")
	_, err = tricks.Update(ctx, owner.ID, trick.ID, TrickFields{})
	require.ErrorIs(t, err, ErrUnidentifiedTrick)
}

// TestGetOrCreateSiteswapStoresCanonicalRotation checks that every rotation
// of a pattern lands on one siteswaps row, stored in canonical rotation,
// whichever way a trick gets its siteswap.
func TestGetOrCreateSiteswapStoresCanonicalRotation(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()

	want, err := GetOrCreateSiteswap(ctx, q, "1663")
	require.NoError(t, err, "GetOrCreateSiteswap(1663)")
	for _, rotation := range []string{"6631", " 3166 ", "6316"} {
		got := must.OK(GetOrCreateSiteswap(ctx, q, rotation))(t, "GetOrCreateSiteswap(%q)", rotation)
		assert.Equal(t, want, got, "GetOrCreateSiteswap(%q) = %v, want the row of 1663, %v", rotation, got, want)
	}
	ss, err := q.GetSiteswap(ctx, want)
	require.NoError(t, err, "GetSiteswap")
	assert.Equal(t, "6631", ss.Notation)

	// Editing a trick's siteswap stores the canonical rotation too.
	owner := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("shower"))
	require.NoError(t, err, "Create")
	name := "shower"
	updated, err := tricks.Update(ctx, owner.ID, trick.ID, TrickFields{Name: &name, Siteswap: "144"})
	require.NoError(t, err, "Update")
	view := must.OK(tricks.View(ctx, updated))(t, "View")
	assert.Equal(t, "441", view.Siteswap)
}

func TestTrickService_ForSiteswap(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)

	_, err := tricks.FindForSiteswap(ctx, owner.ID, "97531")
	require.ErrorIs(t, err, ErrNotFound)
	created, isNew, err := tricks.ForSiteswap(ctx, owner.ID, "97531")
	require.NoError(t, err)
	require.True(t, isNew, "ForSiteswap = %v, %v; want a new trick", isNew, err)
	assert.False(t, created.Name.Valid)
	assert.EqualValues(t, 5, created.NumProps.Int16)
	again, isNew, err := tricks.ForSiteswap(ctx, owner.ID, "97531")
	require.NoError(t, err)
	require.False(t, isNew, "second ForSiteswap = %v, %v, %v; want the same trick", again.ID, isNew, err)
	require.Equal(t, created.ID, again.ID, "second ForSiteswap = %v, %v, %v; want the same trick", again.ID, isNew, err)
	found, err := tricks.FindForSiteswap(ctx, owner.ID, "97531")
	require.NoError(t, err)
	require.Equal(t, created.ID, found.ID, "FindForSiteswap = %v, %v; want %v", found.ID, err, created.ID)

	// Another user's trick for the same pattern isn't theirs.
	other := createTestUser(t, q)
	_, err = tricks.FindForSiteswap(ctx, other.ID, "97531")
	require.ErrorIs(t, err, ErrNotFound)
	_, _, err = tricks.ForSiteswap(ctx, owner.ID, "54")
	require.ErrorIs(t, err, ErrInvalidSiteswap)
}

func TestTrickService_Graph(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)
	other := createTestUser(t, q)

	mills, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("mills-mess"))
	require.NoError(t, err, "Create")
	reverse, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("reverse-cascade"))
	require.NoError(t, err, "Create")
	must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), named("unrelated")))(t, "Create")
	must.OK(tricks.AddReference(ctx, owner.ID, mills.ID, newTestUUID(t), reverse.ID, dbgen.RefKindPrerequisite))(t, "AddReference")

	graph, err := tricks.Graph(ctx, owner.ID, false)
	require.NoError(t, err, "Graph")
	assert.Len(t, graph.Edges, 1)
	assert.Equal(t, mills.ID, graph.Edges[0].FromTrickID)
	assert.Equal(t, reverse.ID, graph.Edges[0].ToTrickID)
	assert.Len(t, graph.Tricks, 2)
	// Another user's graph doesn't show these private tricks.
	if g, err := tricks.Graph(ctx, other.ID, true); err != nil || len(g.Edges) != 0 && containsEdge(g, mills.ID) {
		t.Errorf("another user's graph = %+v, %v; want none of the owner's private relations", g.Edges, err)
	}
}

func containsEdge(g TrickGraph, trickID pgtype.UUID) bool {
	for _, e := range g.Edges {
		if e.FromTrickID == trickID || e.ToTrickID == trickID {
			return true
		}
	}
	return false
}

// Deleting a trick takes its goals with it: one on a trick that is gone
// can never be met, and used to keep showing up on the list it was set
// from with no page left to reach it.
func TestTrickService_DeleteRemovesGoals(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	tricks := NewTrickService(q, pool)
	goals := NewGoalService(q)
	lists := NewListService(q, pool)
	owner := createTestUser(t, q)

	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("shower"))
	require.NoError(t, err, "create trick")
	goal, err := goals.Create(ctx, owner.ID, CreateGoalParams{
		ID:      newTestUUID(t),
		TrickID: trick.ID,
		Target:  &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Target: 100},
	})
	require.NoError(t, err, "create goal")
	list, err := lists.Create(ctx, owner.ID, newTestUUID(t), ListFields{
		Name: "working on", Visibility: dbgen.ListVisibilityPrivate,
	})
	require.NoError(t, err, "create list")
	require.NoError(t, lists.AddGoal(ctx, owner.ID, list.ID, goal.ID), "add goal to list")

	require.NoError(t, tricks.Delete(ctx, owner.ID, trick.ID), "delete trick")

	left, err := goals.ListByUser(ctx, owner.ID)
	require.NoError(t, err, "list goals")
	for _, g := range left {
		assert.NotEqual(t, goal.ID, g.ID, "the deleted trick's goal is still among the user's goals")
	}
	view := must.OK(lists.GetReadable(ctx, owner.ID, list.ID))(t, "get list")
	assert.Empty(t, view.Goals)
	assert.Equal(t, 0, view.Completion.Goals)
	assert.False(t, view.Completion.Completed())
}

// forkColumns is what Fork does with each of a trick's columns: "" for
// copied as it is, else why it is not. A column added to the tricks table
// fails TestForkDecidesEveryColumn until it is listed here, so a fork never
// silently leaves a new column behind, or takes one it should not (a share
// token, say).
var forkColumns = map[string]string{
	"Popularity":   "it ranks the community trick, not a copy of it",
	"SiteswapID":   "",
	"Description":  "",
	"Difficulty":   "",
	"NumProps":     "",
	"Animation":    "",
	"Prop":         "",
	"ID":           "the fork's own",
	"OwnerID":      "the forker",
	"Name":         "copyName keeps it unique among the forker's tricks",
	"CreatedAt":    "now",
	"CreatedBy":    "the forker",
	"UpdatedAt":    "now",
	"UpdatedBy":    "the forker",
	"DeletedAt":    "a fork starts live",
	"DeletedBy":    "a fork starts live",
	"Visibility":   "a fork starts private",
	"PublishedAt":  "a fork starts unpublished",
	"PublishedBy":  "a fork starts without publication credit",
	"MergedIntoID": "a fork is a new trick without a merge destination",
}

func TestForkDecidesEveryColumn(t *testing.T) {
	columns := map[string]bool{}
	for f := range reflect.TypeFor[dbgen.Trick]().Fields() {
		columns[f.Name] = true
		_, decided := forkColumns[f.Name]
		assert.True(t, decided, "tricks.%s is new: say in forkColumns whether Fork copies it", f.Name)
	}
	for name := range forkColumns {
		assert.True(t, columns[name], "forkColumns lists %s, which a trick no longer has", name)
	}
}

func TestTrickService_SharedListGrantsScopedReadAndCopy(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	s := NewTrickService(q, pool)
	lists := NewListService(q, pool)
	logs := NewPracticeLogService(q, pool)
	createTestCommunity(t, q)
	owner, reader := createTestUser(t, q), createTestUser(t, q)

	private := must.OK(s.Create(ctx, owner.ID, newTestUUID(t), TrickFields{
		Name: new("Learning cascade"), Siteswap: "3",
	}))(t)
	another := must.OK(s.Create(ctx, owner.ID, newTestUUID(t), named("Private entry")))(t)
	shared := must.OK(lists.Create(ctx, owner.ID, newTestUUID(t), ListFields{
		Name: "Shared learning plan", Visibility: dbgen.ListVisibilityShared,
	}))(t)
	hidden := must.OK(lists.Create(ctx, owner.ID, newTestUUID(t), ListFields{
		Name: "Hidden", Visibility: dbgen.ListVisibilityPrivate,
	}))(t)
	require.NoError(t, lists.AddTrick(ctx, owner.ID, shared.ID, private.ID))
	require.NoError(t, lists.AddTrick(ctx, owner.ID, hidden.ID, another.ID))
	must.OK(s.AddLink(ctx, owner.ID, private.ID, newTestUUID(t), dbgen.LinkKindSource, "https://example.test/cascade", nil, nil))(t)
	must.OK(s.SetNote(ctx, owner.ID, private.ID, new("Personal note"), nil))(t)
	cascade := must.OK(s.Create(ctx, owner.ID, newTestUUID(t), TrickFields{
		Name: new("Cascade"), Siteswap: "3",
	}))(t)
	cascade = must.OK(s.Publish(ctx, owner, cascade.ID, "Cascade", ""))(t)

	_, err := s.GetDetail(ctx, reader.ID, private.ID)
	require.ErrorIs(t, err, ErrNotFound)
	scoped := WithTrickListAccess(ctx, shared.ID)
	assert.Equal(t, private, must.OK(s.GetDetail(scoped, pgtype.UUID{}, private.ID))(t))
	assert.Len(t, must.OK(s.ListLinks(scoped, pgtype.UUID{}, private.ID))(t), 1)
	_, err = s.GetDetail(scoped, reader.ID, another.ID)
	require.ErrorIs(t, err, ErrNotFound)
	_, err = s.GetDetail(WithTrickListAccess(ctx, hidden.ID), reader.ID, another.ID)
	require.ErrorIs(t, err, ErrNotFound)
	_, err = logs.Create(scoped, reader.ID, CreateLogParams{
		ID: newTestUUID(t), TrickID: private.ID, Metric: dbgen.MetricCatches,
		Grain: dbgen.GrainObservation, Attempts: 1, PerformedAt: time.Now(),
	})
	require.ErrorIs(t, err, ErrNotFound)

	_, err = s.SharedCommunityMatches(ctx, pgtype.UUID{}, private.ID)
	require.ErrorIs(t, err, ErrNotFound)
	matches := must.OK(s.SharedCommunityMatches(scoped, pgtype.UUID{}, private.ID))(t)
	require.Len(t, matches, 1)
	assert.Equal(t, cascade.ID, matches[0].ID)
	copied := must.OK(s.Fork(scoped, reader.ID, private.ID, newTestUUID(t)))(t)
	assert.Equal(t, reader.ID, copied.OwnerID)
	assert.Equal(t, dbgen.TrickVisibilityPrivate, copied.Visibility)
	assert.Len(t, must.OK(s.ListLinks(ctx, reader.ID, copied.ID))(t), 1)
	assert.False(t, must.OK(s.GetNote(ctx, reader.ID, copied.ID))(t).Note.Valid)

	require.NoError(t, lists.Delete(ctx, owner.ID, shared.ID))
	_, err = s.GetDetail(scoped, reader.ID, private.ID)
	require.ErrorIs(t, err, ErrNotFound)
	assert.Equal(t, copied, must.OK(s.GetDetail(ctx, reader.ID, copied.ID))(t))
}

func TestTrickLinkStart(t *testing.T) {
	q, pool := newTestDB(t)
	s := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q).ID
	other := createTestUser(t, q).ID
	a := must.OK(s.Create(ctx, owner, newTestUUID(t), named("cascade")))(t)
	b := must.OK(s.Create(ctx, owner, newTestUUID(t), named("shower")))(t)
	const url = "https://example.org/tutorial"
	first := must.OK(s.AddLink(ctx, owner, a.ID, newTestUUID(t), dbgen.LinkKindMedia, url, nil, new(int32(0))))(t)
	must.OK(s.AddLink(ctx, owner, b.ID, newTestUUID(t), dbgen.LinkKindMedia, url, nil, new(int32(85))))(t)
	assert.Equal(t, optionalInt4(new(int32(0))), first.StartSeconds)
	_, err := s.SetLinkStart(ctx, other, a.ID, first.ID, nil)
	require.Error(t, err)
	_, err = s.SetLinkStart(ctx, owner, b.ID, first.ID, nil)
	require.ErrorIs(t, err, ErrNotFound)
	_, err = s.SetLinkStart(ctx, owner, a.ID, first.ID, new(int32(-1)))
	require.ErrorIs(t, err, ErrLinkStart)
	must.OK(s.SetLinkStart(ctx, owner, a.ID, first.ID, new(int32(42))))(t)
	assert.Equal(t, optionalInt4(new(int32(42))), must.OK(s.ListLinks(ctx, owner, a.ID))(t)[0].StartSeconds)
	assert.Equal(t, optionalInt4(new(int32(85))), must.OK(s.ListLinks(ctx, owner, b.ID))(t)[0].StartSeconds)
	cleared := must.OK(s.SetLinkStart(ctx, owner, a.ID, first.ID, nil))(t)
	assert.False(t, cleared.StartSeconds.Valid)
}
