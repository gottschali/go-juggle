package service

import (
	"context"
	"errors"
	"testing"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

func TestTrickService_OwnershipEnforced(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()

	owner := createTestUser(t, q)
	other := createTestUser(t, q)

	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("cascade"))
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	// other can't even read the trick, so it doesn't exist as far as
	// they're concerned. (A non-owner who can read it gets ErrForbidden;
	// see TestTrickService_ReadableThroughPublicList.)
	if _, err := tricks.Rename(ctx, other.ID, trick.ID, "hijacked"); !errors.Is(err, ErrNotFound) {
		t.Errorf("Rename by a non-owner = %v, want ErrNotFound", err)
	}
	if err := tricks.Delete(ctx, other.ID, trick.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("Delete by a non-owner = %v, want ErrNotFound", err)
	}

	unknown := newTestUUID(t)
	if _, err := tricks.Rename(ctx, owner.ID, unknown, "whatever"); !errors.Is(err, ErrNotFound) {
		t.Errorf("Rename of an unknown trick = %v, want ErrNotFound", err)
	}

	// The owner's own writes should still succeed after the rejected ones.
	newName := "reverse-cascade"
	renamed, err := tricks.Rename(ctx, owner.ID, trick.ID, newName)
	if err != nil {
		t.Fatalf("Rename by the owner: %v", err)
	}
	if !renamed.Name.Valid || renamed.Name.String != newName {
		t.Errorf("Rename did not stick: got %+v, want %q", renamed.Name, newName)
	}
	if err := tricks.Delete(ctx, owner.ID, trick.ID); err != nil {
		t.Fatalf("Delete by the owner: %v", err)
	}

	list, err := tricks.List(ctx, owner.ID)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	for _, tr := range list {
		if tr.ID == trick.ID {
			t.Error("deleted trick still appears in List")
		}
	}
}

// shareOnList puts trick on a fresh list of owner's with the given
// visibility, which is what makes a trick readable by others.
func shareOnList(t *testing.T, lists *ListService, owner, trick pgtype.UUID, visibility dbgen.ListVisibility) dbgen.TrickList {
	t.Helper()
	ctx := context.Background()
	list, err := lists.Create(ctx, owner, newTestUUID(t), ListFields{Name: "list", Visibility: visibility})
	if err != nil {
		t.Fatalf("create list: %v", err)
	}
	if err := lists.AddTrick(ctx, owner, list.ID, trick); err != nil {
		t.Fatalf("add trick to list: %v", err)
	}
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
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	if _, err := tricks.GetReadable(ctx, reader.ID, trick.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("GetReadable of an unshared trick = %v, want ErrNotFound", err)
	}

	// A private list grants no one else access.
	private := shareOnList(t, lists, owner.ID, trick.ID, dbgen.ListVisibilityPrivate)
	if _, err := tricks.GetReadable(ctx, reader.ID, trick.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("GetReadable via a private list = %v, want ErrNotFound", err)
	}

	public := shareOnList(t, lists, owner.ID, trick.ID, dbgen.ListVisibilityPublic)
	if _, err := tricks.GetReadable(ctx, reader.ID, trick.ID); err != nil {
		t.Fatalf("GetReadable via a public list: %v", err)
	}

	// Reading doesn't grant writing.
	if _, err := tricks.Rename(ctx, reader.ID, trick.ID, "hijacked"); !errors.Is(err, ErrForbidden) {
		t.Errorf("Rename by a reader = %v, want ErrForbidden", err)
	}
	if _, err := tricks.AddLink(ctx, reader.ID, trick.ID, newTestUUID(t), dbgen.LinkKindSource, "https://example.com", nil); !errors.Is(err, ErrForbidden) {
		t.Errorf("AddLink by a reader = %v, want ErrForbidden", err)
	}

	// Access goes away with the list.
	if err := lists.Delete(ctx, owner.ID, public.ID); err != nil {
		t.Fatalf("delete public list: %v", err)
	}
	if _, err := tricks.GetReadable(ctx, reader.ID, trick.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("GetReadable after the public list is deleted = %v, want ErrNotFound", err)
	}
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
	if err != nil {
		t.Fatalf("Create own: %v", err)
	}
	shared, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("shared"))
	if err != nil {
		t.Fatalf("Create shared: %v", err)
	}
	hidden, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("hidden"))
	if err != nil {
		t.Fatalf("Create hidden: %v", err)
	}
	shareOnList(t, lists, owner.ID, shared.ID, dbgen.ListVisibilityPublic)
	shareOnList(t, lists, owner.ID, hidden.ID, dbgen.ListVisibilityPrivate)

	readable, err := tricks.ListReadable(ctx, reader.ID)
	if err != nil {
		t.Fatalf("ListReadable: %v", err)
	}
	got := map[pgtype.UUID]bool{}
	for _, tr := range readable {
		got[tr.ID] = true
	}
	if !got[own.ID] || !got[shared.ID] {
		t.Errorf("ListReadable is missing the reader's own trick or the publicly listed one")
	}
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
	if _, err := tricks.Create(ctx, a.ID, newTestUUID(t), named(name)); err != nil {
		t.Fatalf("first user's trick: %v", err)
	}
	if _, err := tricks.Create(ctx, b.ID, newTestUUID(t), named(name)); err != nil {
		t.Fatalf("second user's trick with the same name: %v", err)
	}
	if _, err := tricks.Create(ctx, a.ID, newTestUUID(t), named(name)); err == nil {
		t.Error("the same user reusing a live trick name should fail")
	}
}

func TestTrickService_UpdateMetadata(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()

	owner := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("box"))
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	name, desc := "box", "Columns, sideways."
	difficulty, props := int16(6), int16(3)
	updated, err := tricks.Update(ctx, owner.ID, trick.ID, TrickFields{
		Name: &name, Siteswap: "(4,2x)(2x,4)", Description: &desc, Difficulty: &difficulty, NumProps: &props,
	})
	if err != nil {
		t.Fatalf("Update: %v", err)
	}
	view, err := tricks.View(ctx, updated)
	if err != nil {
		t.Fatalf("View: %v", err)
	}
	if view.Siteswap != "(4,2x)(2x,4)" || view.Description.String != desc || view.Difficulty.Int16 != 6 || view.NumProps.Int16 != 3 {
		t.Errorf("Update did not stick: %+v", view)
	}

	if _, err := tricks.Update(ctx, owner.ID, trick.ID, TrickFields{Name: &name, Siteswap: "not a siteswap"}); !errors.Is(err, ErrInvalidSiteswap) {
		t.Errorf("Update with an invalid siteswap = %v, want ErrInvalidSiteswap", err)
	}

	// Clearing the siteswap leaves a name-only trick.
	cleared, err := tricks.Update(ctx, owner.ID, trick.ID, TrickFields{Name: &name})
	if err != nil {
		t.Fatalf("Update clearing fields: %v", err)
	}
	if cleared.SiteswapID.Valid || cleared.Description.Valid || cleared.Difficulty.Valid {
		t.Errorf("Update should clear unset fields, got %+v", cleared)
	}
}

func TestTrickService_ForkOwnTrickPicksAFreeName(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)

	name := "half-shower"
	src, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: &name, Siteswap: "3"})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	for _, want := range []string{name + " (copy)", name + " (copy 2)"} {
		fork, err := tricks.Fork(ctx, owner.ID, src.ID, newTestUUID(t))
		if err != nil {
			t.Fatalf("Fork: %v", err)
		}
		if fork.Name.String != want || fork.SiteswapID != src.SiteswapID {
			t.Errorf("copy = %q (siteswap %v), want %q with the original's siteswap", fork.Name.String, fork.SiteswapID, want)
		}
	}

	// A nameless trick takes the free nameless slot if there is one, and
	// is named after its siteswap otherwise.
	bare, _, err := tricks.ForSiteswap(ctx, owner.ID, "531")
	if err != nil {
		t.Fatalf("ForSiteswap: %v", err)
	}
	fork, err := tricks.Fork(ctx, owner.ID, bare.ID, newTestUUID(t))
	if err != nil {
		t.Fatalf("Fork nameless: %v", err)
	}
	if fork.Name.String != "531 (copy)" {
		t.Errorf("copy of a nameless trick = %q, want \"531 (copy)\"", fork.Name.String)
	}
}

func TestTrickService_ForkCopiesMetadataAndLinksButNotReferences(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	lists := NewListService(q, pool)
	ctx := context.Background()

	owner := createTestUser(t, q)
	forker := createTestUser(t, q)
	difficulty := int16(5)
	src, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{
		Name: ptr("mills-mess"), Siteswap: "3", Difficulty: &difficulty,
	})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	prereq, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("reverse-cascade"))
	if err != nil {
		t.Fatalf("Create prerequisite: %v", err)
	}
	if _, err := tricks.AddLink(ctx, owner.ID, src.ID, newTestUUID(t), dbgen.LinkKindMedia, "https://example.com/mills.gif", nil); err != nil {
		t.Fatalf("AddLink: %v", err)
	}
	if _, err := tricks.AddReference(ctx, owner.ID, src.ID, newTestUUID(t), prereq.ID, dbgen.RefKindPrerequisite); err != nil {
		t.Fatalf("AddReference: %v", err)
	}

	if _, err := tricks.Fork(ctx, forker.ID, src.ID, newTestUUID(t)); !errors.Is(err, ErrNotFound) {
		t.Fatalf("Fork of an unreadable trick = %v, want ErrNotFound", err)
	}
	shareOnList(t, lists, owner.ID, src.ID, dbgen.ListVisibilityPublic)

	fork, err := tricks.Fork(ctx, forker.ID, src.ID, newTestUUID(t))
	if err != nil {
		t.Fatalf("Fork: %v", err)
	}
	if fork.OwnerID != forker.ID || fork.Name != src.Name || fork.SiteswapID != src.SiteswapID || fork.Difficulty != src.Difficulty {
		t.Errorf("Fork = %+v, want a copy of %+v owned by the forker", fork, src)
	}
	links, err := tricks.ListLinks(ctx, forker.ID, fork.ID)
	if err != nil {
		t.Fatalf("ListLinks: %v", err)
	}
	if len(links) != 1 || links[0].Url != "https://example.com/mills.gif" {
		t.Errorf("fork's links = %+v, want the original's one link", links)
	}
	refs, err := tricks.ListReferences(ctx, forker.ID, fork.ID)
	if err != nil {
		t.Fatalf("ListReferences: %v", err)
	}
	if len(refs) != 0 {
		t.Errorf("fork's references = %+v, want none", refs)
	}

	// The original's reference points at a trick the forker can't read,
	// so it's hidden from them even on the original.
	refs, err = tricks.ListReferences(ctx, forker.ID, src.ID)
	if err != nil {
		t.Fatalf("ListReferences on the original: %v", err)
	}
	if len(refs) != 0 {
		t.Errorf("references to unreadable tricks should be hidden, got %+v", refs)
	}
	refs, err = tricks.ListReferences(ctx, owner.ID, src.ID)
	if err != nil {
		t.Fatalf("ListReferences as the owner: %v", err)
	}
	if len(refs) != 1 || refs[0].Target.ID != prereq.ID || refs[0].Kind != dbgen.RefKindPrerequisite || refs[0].Incoming {
		t.Errorf("owner's references = %+v, want the prerequisite", refs)
	}
}

func TestTrickService_ReferencesShowOnBothTricks(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)

	mills, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("mills-mess"))
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	reverse, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("reverse-cascade"))
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	ref, err := tricks.AddReference(ctx, owner.ID, mills.ID, newTestUUID(t), reverse.ID, dbgen.RefKindPrerequisite)
	if err != nil {
		t.Fatalf("AddReference: %v", err)
	}

	// The prerequisite sees it as a backlink.
	refs, err := tricks.ListReferences(ctx, owner.ID, reverse.ID)
	if err != nil {
		t.Fatalf("ListReferences: %v", err)
	}
	if len(refs) != 1 || !refs[0].Incoming || refs[0].Target.ID != mills.ID || refs[0].Kind != dbgen.RefKindPrerequisite {
		t.Fatalf("prerequisite's references = %+v, want an incoming prerequisite from the mills mess", refs)
	}

	// Removing it (through the trick that holds it) removes both sides.
	if err := tricks.RemoveReference(ctx, owner.ID, mills.ID, ref.ID); err != nil {
		t.Fatalf("RemoveReference: %v", err)
	}
	for _, id := range []pgtype.UUID{mills.ID, reverse.ID} {
		if refs, err := tricks.ListReferences(ctx, owner.ID, id); err != nil || len(refs) != 0 {
			t.Errorf("references after removal = %+v, %v; want none", refs, err)
		}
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
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	shareOnList(t, lists, owner.ID, trick.ID, dbgen.ListVisibilityPublic)

	difficulty := int16(8)
	if _, err := tricks.SetNote(ctx, reader.ID, trick.ID, ptr("left hand is weak"), &difficulty); err != nil {
		t.Fatalf("SetNote by a reader: %v", err)
	}
	mine, err := tricks.GetNote(ctx, reader.ID, trick.ID)
	if err != nil {
		t.Fatalf("GetNote: %v", err)
	}
	if mine.Note.String != "left hand is weak" || mine.Difficulty.Int16 != 8 {
		t.Errorf("reader's note = %+v", mine)
	}
	theirs, err := tricks.GetNote(ctx, owner.ID, trick.ID)
	if err != nil {
		t.Fatalf("GetNote as the owner: %v", err)
	}
	if theirs.Note.Valid || theirs.Difficulty.Valid {
		t.Errorf("owner sees the reader's note: %+v", theirs)
	}
	// The trick's own difficulty is untouched.
	got, err := tricks.Get(ctx, owner.ID, trick.ID)
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if got.Difficulty.Valid {
		t.Errorf("a private rating overwrote the trick's difficulty: %+v", got.Difficulty)
	}

	cleared, err := tricks.SetNote(ctx, reader.ID, trick.ID, ptr("  "), nil)
	if err != nil {
		t.Fatalf("SetNote clearing: %v", err)
	}
	if cleared.Note.Valid || cleared.Difficulty.Valid {
		t.Errorf("clearing the note = %+v, want empty", cleared)
	}
}

func ptr[T any](v T) *T { return &v }

func TestTrickService_NeedsNameOrSiteswap(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)

	if _, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Name: ptr("  ")}); !errors.Is(err, ErrUnidentifiedTrick) {
		t.Errorf("Create with a blank name and no siteswap = %v, want ErrUnidentifiedTrick", err)
	}
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: "97531"})
	if err != nil {
		t.Fatalf("Create a siteswap-only trick: %v", err)
	}
	if _, err := tricks.Update(ctx, owner.ID, trick.ID, TrickFields{}); !errors.Is(err, ErrUnidentifiedTrick) {
		t.Errorf("Update clearing both = %v, want ErrUnidentifiedTrick", err)
	}
}

// TestGetOrCreateSiteswapStoresCanonicalRotation checks that every rotation
// of a pattern lands on one siteswaps row, stored in canonical rotation,
// whichever way a trick gets its siteswap.
func TestGetOrCreateSiteswapStoresCanonicalRotation(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()

	want, err := GetOrCreateSiteswap(ctx, q, "1663")
	if err != nil {
		t.Fatalf("GetOrCreateSiteswap(1663): %v", err)
	}
	for _, rotation := range []string{"6631", " 3166 ", "6316"} {
		got, err := GetOrCreateSiteswap(ctx, q, rotation)
		if err != nil {
			t.Fatalf("GetOrCreateSiteswap(%q): %v", rotation, err)
		}
		if got != want {
			t.Errorf("GetOrCreateSiteswap(%q) = %v, want the row of 1663, %v", rotation, got, want)
		}
	}
	ss, err := q.GetSiteswap(ctx, want)
	if err != nil {
		t.Fatalf("GetSiteswap: %v", err)
	}
	if ss.Notation != "6631" {
		t.Errorf("stored notation = %q, want the canonical rotation 6631", ss.Notation)
	}

	// Editing a trick's siteswap stores the canonical rotation too.
	owner := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("shower"))
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	name := "shower"
	updated, err := tricks.Update(ctx, owner.ID, trick.ID, TrickFields{Name: &name, Siteswap: "144"})
	if err != nil {
		t.Fatalf("Update: %v", err)
	}
	view, err := tricks.View(ctx, updated)
	if err != nil {
		t.Fatalf("View: %v", err)
	}
	if view.Siteswap != "441" {
		t.Errorf("Update stored %q, want the canonical rotation 441", view.Siteswap)
	}
}

func TestTrickService_ForSiteswap(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)

	if _, err := tricks.FindForSiteswap(ctx, owner.ID, "97531"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("FindForSiteswap before any trick: err = %v, want ErrNotFound", err)
	}
	created, isNew, err := tricks.ForSiteswap(ctx, owner.ID, "97531")
	if err != nil || !isNew {
		t.Fatalf("ForSiteswap = %v, %v; want a new trick", isNew, err)
	}
	if created.Name.Valid || created.NumProps.Int16 != 5 {
		t.Errorf("created = %+v, want siteswap-only with 5 props", created)
	}
	again, isNew, err := tricks.ForSiteswap(ctx, owner.ID, "97531")
	if err != nil || isNew || again.ID != created.ID {
		t.Fatalf("second ForSiteswap = %v, %v, %v; want the same trick", again.ID, isNew, err)
	}
	found, err := tricks.FindForSiteswap(ctx, owner.ID, "97531")
	if err != nil || found.ID != created.ID {
		t.Fatalf("FindForSiteswap = %v, %v; want %v", found.ID, err, created.ID)
	}

	// Another user's trick for the same pattern isn't theirs.
	other := createTestUser(t, q)
	if _, err := tricks.FindForSiteswap(ctx, other.ID, "97531"); !errors.Is(err, ErrNotFound) {
		t.Errorf("other user's FindForSiteswap: err = %v, want ErrNotFound", err)
	}
	if _, _, err := tricks.ForSiteswap(ctx, owner.ID, "54"); !errors.Is(err, ErrInvalidSiteswap) {
		t.Errorf("invalid pattern: err = %v, want ErrInvalidSiteswap", err)
	}
}

func TestTrickService_Graph(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)
	other := createTestUser(t, q)

	mills, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("mills-mess"))
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	reverse, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("reverse-cascade"))
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	if _, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("unrelated")); err != nil {
		t.Fatalf("Create: %v", err)
	}
	if _, err := tricks.AddReference(ctx, owner.ID, mills.ID, newTestUUID(t), reverse.ID, dbgen.RefKindPrerequisite); err != nil {
		t.Fatalf("AddReference: %v", err)
	}

	graph, err := tricks.Graph(ctx, owner.ID, false)
	if err != nil {
		t.Fatalf("Graph: %v", err)
	}
	if len(graph.Edges) != 1 || graph.Edges[0].FromTrickID != mills.ID || graph.Edges[0].ToTrickID != reverse.ID {
		t.Errorf("edges = %+v, want the one prerequisite", graph.Edges)
	}
	if len(graph.Tricks) != 2 {
		t.Errorf("graph has %d tricks, want the two related ones", len(graph.Tricks))
	}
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
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	goal, err := goals.Create(ctx, owner.ID, CreateGoalParams{
		ID:      newTestUUID(t),
		TrickID: trick.ID,
		Target:  &GoalTarget{Metric: dbgen.MetricCatches, Stat: dbgen.GoalStatBest, Target: 100},
	})
	if err != nil {
		t.Fatalf("create goal: %v", err)
	}
	list, err := lists.Create(ctx, owner.ID, newTestUUID(t), ListFields{
		Name: "working on", Visibility: dbgen.ListVisibilityPrivate,
	})
	if err != nil {
		t.Fatalf("create list: %v", err)
	}
	if err := lists.AddGoal(ctx, owner.ID, list.ID, goal.ID); err != nil {
		t.Fatalf("add goal to list: %v", err)
	}

	if err := tricks.Delete(ctx, owner.ID, trick.ID); err != nil {
		t.Fatalf("delete trick: %v", err)
	}

	left, err := goals.ListByUser(ctx, owner.ID)
	if err != nil {
		t.Fatalf("list goals: %v", err)
	}
	for _, g := range left {
		if g.ID == goal.ID {
			t.Error("the deleted trick's goal is still among the user's goals")
		}
	}
	view, err := lists.GetReadable(ctx, owner.ID, list.ID)
	if err != nil {
		t.Fatalf("get list: %v", err)
	}
	if len(view.Goals) != 0 {
		t.Errorf("list goals = %+v, want none: its only goal's trick is gone", view.Goals)
	}
	if view.Completion.Goals != 0 || view.Completion.Completed() {
		t.Errorf("completion = %+v, want an empty one rather than a finished list", view.Completion)
	}
}
