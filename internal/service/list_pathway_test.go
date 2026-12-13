package service

import (
	"context"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
)

func edgesOf(t *testing.T, f listFixture) []ListEdge {
	t.Helper()
	return must.OK(f.lists.Pathway(context.Background(), f.owner.ID, f.list.ID))(t, "Pathway").Edges
}

func TestReaches(t *testing.T) {
	a, b, c, d := newTestUUID(t), newTestUUID(t), newTestUUID(t), newTestUUID(t)
	edges := []ListEdge{{a, b}, {b, c}}
	assert.True(t, reaches(edges, a, c))
	assert.True(t, reaches(edges, a, a), "an item reaches itself")
	assert.False(t, reaches(edges, c, a), "edges are directed")
	assert.False(t, reaches(edges, a, d))
}

func TestListService_PathwayModeChainsTheOrderOnce(t *testing.T) {
	f := newListFixture(t, 3)
	ctx := context.Background()
	assert.Equal(t, dbgen.ListModeSequence, f.list.Mode)
	assert.Empty(t, edgesOf(t, f), "a sequence has no edges")

	list := must.OK(f.lists.SetMode(ctx, f.owner.ID, f.list.ID, dbgen.ListModePathway))(t, "SetMode")
	assert.Equal(t, dbgen.ListModePathway, list.Mode)
	assert.Equal(t, []ListEdge{{f.itemIDs[0], f.itemIDs[1]}, {f.itemIDs[1], f.itemIDs[2]}}, edgesOf(t, f))

	// Back to a sequence keeps the edges; forward again does not chain twice.
	require.NoError(t, f.lists.RemoveEdge(ctx, f.owner.ID, f.list.ID, f.itemIDs[1], f.itemIDs[2]))
	must.OK(f.lists.SetMode(ctx, f.owner.ID, f.list.ID, dbgen.ListModeSequence))(t, "to sequence")
	must.OK(f.lists.SetMode(ctx, f.owner.ID, f.list.ID, dbgen.ListModePathway))(t, "to pathway")
	assert.Equal(t, []ListEdge{{f.itemIDs[0], f.itemIDs[1]}}, edgesOf(t, f))
}

func TestListService_AddEdgeRejectsCyclesAndStrangers(t *testing.T) {
	f := newListFixture(t, 3)
	ctx := context.Background()
	a, b, c := f.itemIDs[0], f.itemIDs[1], f.itemIDs[2]

	require.NoError(t, f.lists.AddEdge(ctx, f.owner.ID, f.list.ID, a, b))
	require.NoError(t, f.lists.AddEdge(ctx, f.owner.ID, f.list.ID, a, b), "adding twice is a no-op")
	require.NoError(t, f.lists.AddEdge(ctx, f.owner.ID, f.list.ID, b, c))
	assert.Len(t, edgesOf(t, f), 2)

	require.ErrorIs(t, f.lists.AddEdge(ctx, f.owner.ID, f.list.ID, c, a), ErrEdgeCycle)
	require.ErrorIs(t, f.lists.AddEdge(ctx, f.owner.ID, f.list.ID, b, a), ErrEdgeCycle)
	require.ErrorIs(t, f.lists.AddEdge(ctx, f.owner.ID, f.list.ID, a, a), ErrEdgeSelf)
	require.ErrorIs(t, f.lists.AddEdge(ctx, f.owner.ID, f.list.ID, a, newTestUUID(t)), ErrNotFound)
	// A diamond is not a cycle.
	require.NoError(t, f.lists.AddEdge(ctx, f.owner.ID, f.list.ID, a, c))

	other := createTestUser(t, f.q)
	require.ErrorIs(t, f.lists.AddEdge(ctx, other.ID, f.list.ID, a, b), ErrNotFound, "a private list is not there for others")
	require.ErrorIs(t, f.lists.RemoveEdge(ctx, f.owner.ID, f.list.ID, c, b), ErrNotFound, "no such edge")
}

func TestListService_EdgesCannotCrossLists(t *testing.T) {
	f := newListFixture(t, 2)
	ctx := context.Background()
	other := must.OK(f.lists.Create(ctx, f.owner.ID, newTestUUID(t), ListFields{Name: "other", Visibility: dbgen.ListVisibilityPrivate}))(t, "create")
	require.NoError(t, f.lists.AddTrick(ctx, f.owner.ID, other.ID, f.items[0].ID))
	entries := must.OK(f.lists.Entries(ctx, f.owner.ID, other.ID))(t, "entries")

	require.ErrorIs(t, f.lists.AddEdge(ctx, f.owner.ID, f.list.ID, f.itemIDs[0], entries[0].ID), ErrNotFound)
}

func TestListService_RemovingAnItemJoinsItsNeighbours(t *testing.T) {
	f := newListFixture(t, 4)
	ctx := context.Background()
	a, b, c, d := f.itemIDs[0], f.itemIDs[1], f.itemIDs[2], f.itemIDs[3]
	must.OK(f.lists.SetMode(ctx, f.owner.ID, f.list.ID, dbgen.ListModePathway))(t, "pathway")

	require.NoError(t, f.lists.RemoveItem(ctx, f.owner.ID, f.list.ID, b))
	assert.Equal(t, []ListEdge{{c, d}, {a, c}}, edgesOf(t, f), "a -> b -> c became a -> c")

	// Removing a trick by trick id does the same.
	require.NoError(t, f.lists.RemoveTrick(ctx, f.owner.ID, f.list.ID, f.items[2].ID))
	assert.ElementsMatch(t, []ListEdge{{a, d}}, edgesOf(t, f))
}

func TestContract(t *testing.T) {
	a, b, c, d, x := newTestUUID(t), newTestUUID(t), newTestUUID(t), newTestUUID(t), newTestUUID(t)
	gone := func(ids ...pgtype.UUID) map[pgtype.UUID]bool {
		m := map[pgtype.UUID]bool{}
		for _, id := range ids {
			m[id] = true
		}
		return m
	}
	edges := []ListEdge{{a, b}, {b, c}}
	assert.Equal(t, edges, contract(edges, nil), "nothing gone, nothing changes")
	assert.Equal(t, []ListEdge{{a, c}}, contract(edges, gone(b)), "a -> b -> c becomes a -> c")
	assert.Equal(t, []ListEdge{{a, d}}, contract([]ListEdge{{a, b}, {b, c}, {c, d}}, gone(b, c)), "a run of gone items")
	assert.Equal(t, []ListEdge{{a, x}, {x, d}},
		contract([]ListEdge{{a, b}, {b, d}, {a, x}, {x, d}}, gone(b)),
		"no a -> d where a -> x -> d already leads there")
	assert.ElementsMatch(t, []ListEdge{{a, c}, {a, d}, {x, c}, {x, d}},
		contract([]ListEdge{{a, b}, {x, b}, {b, c}, {b, d}}, gone(b)), "every predecessor to every successor")
}

func TestListService_RemovingAnItemAddsNoRedundantJoin(t *testing.T) {
	f := newListFixture(t, 4)
	ctx := context.Background()
	a, b, c, d := f.itemIDs[0], f.itemIDs[1], f.itemIDs[2], f.itemIDs[3]
	for _, e := range []ListEdge{{a, b}, {b, d}, {a, c}, {c, d}} {
		require.NoError(t, f.lists.AddEdge(ctx, f.owner.ID, f.list.ID, e.From, e.To))
	}

	require.NoError(t, f.lists.RemoveItem(ctx, f.owner.ID, f.list.ID, b))
	assert.ElementsMatch(t, []ListEdge{{a, c}, {c, d}}, edgesOf(t, f), "a -> c -> d already leads from a to d")
}

func TestListService_ADeletedTrickDoesNotCutThePath(t *testing.T) {
	f := newListFixture(t, 3)
	ctx := context.Background()
	a, c := f.itemIDs[0], f.itemIDs[2]
	must.OK(f.lists.SetMode(ctx, f.owner.ID, f.list.ID, dbgen.ListModePathway))(t, "pathway")

	require.NoError(t, f.tricks.Delete(ctx, f.owner.ID, f.items[1].ID))
	assert.Equal(t, []ListEdge{{a, c}}, edgesOf(t, f), "a -> (deleted) -> c reads as a -> c")
	require.ErrorIs(t, f.lists.AddEdge(ctx, f.owner.ID, f.list.ID, c, a), ErrEdgeCycle, "the join counts for cycles")

	// The join can be taken away like any edge.
	require.NoError(t, f.lists.RemoveEdge(ctx, f.owner.ID, f.list.ID, a, c))
	assert.Empty(t, edgesOf(t, f))
}

func TestListService_PathwayTicksAreTheViewersOwn(t *testing.T) {
	f := newListFixture(t, 2)
	ctx := context.Background()
	must.OK(f.lists.Update(ctx, f.owner.ID, f.list.ID, ListPatch{Visibility: new(dbgen.ListVisibilityShared)}))(t, "share")
	viewer := createTestUser(t, f.q)

	require.NoError(t, f.lists.Tick(ctx, viewer.ID, f.list.ID, f.itemIDs[0], true), "a reader can tick")
	require.NoError(t, f.lists.Tick(ctx, viewer.ID, f.list.ID, f.itemIDs[0], true), "twice is fine")
	mine := must.OK(f.lists.Pathway(ctx, viewer.ID, f.list.ID))(t, "viewer pathway")
	assert.Equal(t, []pgtype.UUID{f.itemIDs[0]}, mine.Ticked)
	theirs := must.OK(f.lists.Pathway(ctx, f.owner.ID, f.list.ID))(t, "owner pathway")
	assert.Empty(t, theirs.Ticked, "the owner does not see the viewer's ticks")

	require.NoError(t, f.lists.Tick(ctx, viewer.ID, f.list.ID, f.itemIDs[0], false))
	assert.Empty(t, must.OK(f.lists.Pathway(ctx, viewer.ID, f.list.ID))(t, "after untick").Ticked)
	require.ErrorIs(t, f.lists.Tick(ctx, viewer.ID, f.list.ID, newTestUUID(t), true), ErrNotFound)
}

func TestListService_SuggestionsFromPrerequisitesAreOwnerOnlyAndNotAdded(t *testing.T) {
	f := newListFixture(t, 3)
	ctx := context.Background()
	// trick 2 needs trick 0, which is the one it refers to.
	must.OK(f.tricks.AddReference(ctx, f.owner.ID, f.items[2].ID, newTestUUID(t), f.items[0].ID, dbgen.RefKindPrerequisite))(t, "reference")
	must.OK(f.lists.Update(ctx, f.owner.ID, f.list.ID, ListPatch{Visibility: new(dbgen.ListVisibilityShared)}))(t, "share")

	p := must.OK(f.lists.Pathway(ctx, f.owner.ID, f.list.ID))(t, "owner")
	assert.Equal(t, []ListEdge{{f.itemIDs[0], f.itemIDs[2]}}, p.Suggestions)
	assert.Empty(t, p.Edges, "a suggestion is not an edge")

	viewer := createTestUser(t, f.q)
	assert.Empty(t, must.OK(f.lists.Pathway(ctx, viewer.ID, f.list.ID))(t, "viewer").Suggestions)

	// Once the list has the order the suggestion implies, it stops being one.
	require.NoError(t, f.lists.AddEdge(ctx, f.owner.ID, f.list.ID, f.itemIDs[0], f.itemIDs[1]))
	require.NoError(t, f.lists.AddEdge(ctx, f.owner.ID, f.list.ID, f.itemIDs[1], f.itemIDs[2]))
	assert.Empty(t, must.OK(f.lists.Pathway(ctx, f.owner.ID, f.list.ID))(t, "implied").Suggestions)
}

func TestListService_ForkCopiesThePathway(t *testing.T) {
	f := newListFixture(t, 3)
	ctx := context.Background()
	must.OK(f.lists.SetMode(ctx, f.owner.ID, f.list.ID, dbgen.ListModePathway))(t, "pathway")
	require.NoError(t, f.lists.AddEdge(ctx, f.owner.ID, f.list.ID, f.itemIDs[0], f.itemIDs[2]))
	require.NoError(t, f.lists.Tick(ctx, f.owner.ID, f.list.ID, f.itemIDs[0], true))

	fork := must.OK(f.lists.Fork(ctx, f.owner.ID, f.list.ID, newTestUUID(t)))(t, "Fork")
	assert.Equal(t, dbgen.ListModePathway, fork.Mode)
	entries := must.OK(f.lists.Entries(ctx, f.owner.ID, fork.ID))(t, "fork entries")
	require.Len(t, entries, 3)
	p := must.OK(f.lists.Pathway(ctx, f.owner.ID, fork.ID))(t, "fork pathway")
	assert.ElementsMatch(t, []ListEdge{
		{entries[0].ID, entries[1].ID}, {entries[1].ID, entries[2].ID}, {entries[0].ID, entries[2].ID},
	}, p.Edges)
	assert.Empty(t, p.Ticked, "ticks are the user's, not the list's")
	assert.NotContains(t, []pgtype.UUID{entries[0].ID, entries[1].ID, entries[2].ID}, f.itemIDs[0], "the copy has items of its own")
}
