package service

import (
	"context"
	"fmt"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"
)

// listFixture is a user with a list holding n named tricks, in order.
type listFixture struct {
	q      *dbgen.Queries
	lists  *ListService
	tricks *TrickService
	owner  dbgen.User
	list   dbgen.TrickList
	items  []dbgen.Trick
}

func newListFixture(t *testing.T, n int) listFixture {
	t.Helper()
	q, pool := newTestDB(t)
	f := listFixture{q: q, lists: NewListService(q, pool), tricks: NewTrickService(q, pool)}
	ctx := context.Background()
	f.owner = createTestUser(t, q)
	f.list = must.OK(f.lists.Create(ctx, f.owner.ID, newTestUUID(t), ListFields{Name: "list", Visibility: dbgen.ListVisibilityPrivate}))(t, "create list")
	for i := range n {
		trick, err := f.tricks.Create(ctx, f.owner.ID, newTestUUID(t), named(fmt.Sprintf("trick %d", i)))
		require.NoError(t, err, "create trick")
		require.NoError(t, f.lists.AddTrick(ctx, f.owner.ID, f.list.ID, trick.ID), "AddTrick")
		f.items = append(f.items, trick)
	}
	return f
}

// order returns the list's trick ids and positions, in list order.
func (f listFixture) order(t *testing.T) ([]pgtype.UUID, []string) {
	t.Helper()
	entries := must.OK(f.lists.Entries(context.Background(), f.owner.ID, f.list.ID))(t, "Entries")
	ids := make([]pgtype.UUID, len(entries))
	positions := make([]string, len(entries))
	for i, e := range entries {
		ids[i], positions[i] = e.Trick.ID, e.Position
	}
	return ids, positions
}

func TestListService_AddIsIdempotentAndAppends(t *testing.T) {
	f := newListFixture(t, 3)
	ctx := context.Background()

	err := f.lists.AddTrick(ctx, f.owner.ID, f.list.ID, f.items[0].ID)
	require.NoError(t, err, "re-adding a member")
	ids, _ := f.order(t)
	want := []pgtype.UUID{f.items[0].ID, f.items[1].ID, f.items[2].ID}
	require.True(t, equalIDs(ids, want))

	// Removing and re-adding puts it at the end.
	require.NoError(t, f.lists.RemoveTrick(ctx, f.owner.ID, f.list.ID, f.items[0].ID), "RemoveTrick")
	require.NoError(t, f.lists.AddTrick(ctx, f.owner.ID, f.list.ID, f.items[0].ID), "AddTrick after remove")
	ids, _ = f.order(t)
	want = []pgtype.UUID{f.items[1].ID, f.items[2].ID, f.items[0].ID}
	require.True(t, equalIDs(ids, want))
}

func TestListService_MoveByNeighbours(t *testing.T) {
	f := newListFixture(t, 4)
	ctx := context.Background()
	a, b, c, d := f.items[0].ID, f.items[1].ID, f.items[2].ID, f.items[3].ID
	_, pos := f.order(t)

	// Move d between a and b.
	_, err := f.lists.Move(ctx, f.owner.ID, f.list.ID, d, &pos[0], &pos[1])
	require.NoError(t, err, "Move")
	ids, pos := f.order(t)
	want := []pgtype.UUID{a, d, b, c}
	require.True(t, equalIDs(ids, want))

	// Move a to the end.
	must.OK(f.lists.Move(ctx, f.owner.ID, f.list.ID, a, &pos[3], nil))(t, "Move to end")
	ids, pos = f.order(t)
	want = []pgtype.UUID{d, b, c, a}
	require.True(t, equalIDs(ids, want))

	// Neighbours that no longer bracket a gap fail loudly instead of
	// landing somewhere unexpected: d and c aren't adjacent any more.
	_, err = f.lists.Move(ctx, f.owner.ID, f.list.ID, a, &pos[0], &pos[2])
	require.ErrorIs(t, err, ErrStaleNeighbours)
	stale := "0"
	_, err = f.lists.Move(ctx, f.owner.ID, f.list.ID, a, &stale, nil)
	require.ErrorIs(t, err, ErrStaleNeighbours)
	_, err = f.lists.Move(ctx, f.owner.ID, f.list.ID, newTestUUID(t), nil, &pos[0])
	require.ErrorIs(t, err, ErrNotFound)
}

func TestListService_MoveRebalancesWhenExhausted(t *testing.T) {
	f := newListFixture(t, 3)
	ctx := context.Background()

	// Repeatedly moving the last item to the front eats the head's key
	// budget (see fracindex's package doc) until a rebalance kicks in.
	for i := range 80 {
		ids, pos := f.order(t)
		last := ids[len(ids)-1]
		must.OK(f.lists.Move(ctx, f.owner.ID, f.list.ID, last, nil, &pos[0]))(t, "move %d", i)
		got, _ := f.order(t)
		want := append([]pgtype.UUID{last}, ids[:len(ids)-1]...)
		require.True(t, equalIDs(got, want), "move %d: order = %v, want %v", i, got, want)
	}
}

func TestListService_VisibilityAndOwnership(t *testing.T) {
	f := newListFixture(t, 1)
	ctx := context.Background()
	other := createTestUser(t, f.q)

	// Someone else's private list doesn't exist as far as other knows.
	_, err := f.lists.GetReadable(ctx, other.ID, f.list.ID)
	require.ErrorIs(t, err, ErrNotFound)
	_, err = f.lists.Entries(ctx, other.ID, f.list.ID)
	require.ErrorIs(t, err, ErrNotFound)

	public := dbgen.ListVisibilityPublic
	must.OK(f.lists.Update(ctx, f.owner.ID, f.list.ID, ListPatch{Visibility: &public}))(t, "make public")
	entries, err := f.lists.Entries(ctx, other.ID, f.list.ID)
	require.NoError(t, err)
	require.Len(t, entries, 1, "Entries of a public list = %v, %v; want its one item", entries, err)
	discovered, _, err := f.lists.Discover(ctx, other.ID, DiscoverParams{Search: f.list.Name, Sort: SortRecent, Limit: 10})
	require.NoError(t, err, "Discover")
	assert.True(t, containsList(discovered, f.list.ID), "a public list should be discoverable by everyone")

	// Read-only to everyone but the owner.
	_, err = f.lists.Update(ctx, other.ID, f.list.ID, ListPatch{Name: new("mine now")})
	require.ErrorIs(t, err, ErrForbidden)
	err = f.lists.Delete(ctx, other.ID, f.list.ID)
	require.ErrorIs(t, err, ErrForbidden)
	err = f.lists.AddTrick(ctx, other.ID, f.list.ID, f.items[0].ID)
	require.ErrorIs(t, err, ErrForbidden)
	_, err = f.lists.Move(ctx, other.ID, f.list.ID, f.items[0].ID, nil, nil)
	require.ErrorIs(t, err, ErrForbidden)

	// Adding someone else's unreadable trick to your own list doesn't
	// work either, so a list can't be used to smuggle in access.
	hidden, err := f.tricks.Create(ctx, f.owner.ID, newTestUUID(t), named("hidden"))
	require.NoError(t, err, "create hidden trick")
	mine, err := f.lists.Create(ctx, other.ID, newTestUUID(t), ListFields{Name: "list", Visibility: dbgen.ListVisibilityPrivate})
	require.NoError(t, err, "create other's list")
	err = f.lists.AddTrick(ctx, other.ID, mine.ID, hidden.ID)
	require.ErrorIs(t, err, ErrNotFound)
	// ... but a readable one (from the public list) can be saved.
	require.NoError(t, f.lists.AddTrick(ctx, other.ID, mine.ID, f.items[0].ID), "AddTrick of a readable trick")
}

func TestListService_PatchKeepsUnsetFields(t *testing.T) {
	q, pool := newTestDB(t)
	lists := NewListService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)

	list, err := lists.Create(ctx, owner.ID, newTestUUID(t), ListFields{
		Name: "list", Description: new("warmups"), Icon: new("Fire"), Visibility: dbgen.ListVisibilityPrivate,
	})
	require.NoError(t, err, "Create")

	renamed, err := lists.Update(ctx, owner.ID, list.ID, ListPatch{Name: new("renamed")})
	require.NoError(t, err, "rename")
	assert.Equal(t, "renamed", renamed.Name)
	assert.Equal(t, "warmups", renamed.Description.String)
	assert.Equal(t, "Fire", renamed.Icon.String)

	cleared := must.OK(lists.Update(ctx, owner.ID, list.ID, ListPatch{Description: new("")}))(t, "clear description")
	assert.False(t, cleared.Description.Valid)
	assert.Equal(t, "Fire", cleared.Icon.String)
}

func TestListService_ContainingAndDeletedTricks(t *testing.T) {
	f := newListFixture(t, 2)
	ctx := context.Background()

	containing, err := f.lists.Containing(ctx, f.owner.ID, f.items[0].ID)
	require.NoError(t, err, "Containing")
	assert.Len(t, containing, 1, "Containing = %v, want [%v]", containing, f.list.ID)
	assert.Equal(t, f.list.ID, containing[0])

	// A deleted trick drops off its lists.
	require.NoError(t, f.tricks.Delete(ctx, f.owner.ID, f.items[0].ID), "delete trick")
	ids, _ := f.order(t)
	assert.True(t, equalIDs(ids, []pgtype.UUID{f.items[1].ID}))
	view := must.OK(f.lists.GetReadable(ctx, f.owner.ID, f.list.ID))(t, "GetReadable")
	assert.EqualValues(t, 1, view.ItemCount)
}

func TestAdjacent(t *testing.T) {
	order := []string{"a", "b", "c"}
	s := func(v string) *string { return &v }
	cases := []struct {
		after, before *string
		want          bool
	}{
		{nil, s("a"), true},
		{s("a"), s("b"), true},
		{s("c"), nil, true},
		{nil, nil, false},
		{s("a"), s("c"), false},
		{s("b"), s("a"), false},
		{s("x"), nil, false},
		{nil, s("b"), false},
	}
	for _, c := range cases {
		got := adjacent(order, c.after, c.before)
		assert.Equal(t, c.want, got, "adjacent(%v, %v) = %v, want %v", deref(c.after), deref(c.before), got, c.want)
	}
	assert.True(t, adjacent(nil, nil, nil), "an empty list's only gap is (start, end)")
}

func deref(s *string) string {
	if s == nil {
		return "<nil>"
	}
	return *s
}

func equalIDs(a, b []pgtype.UUID) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

func containsList(lists []ListView, id pgtype.UUID) bool {
	for _, l := range lists {
		if l.ID == id {
			return true
		}
	}
	return false
}

func TestListService_AddSiteswapsReusesTricksAndSkipsMembers(t *testing.T) {
	f := newListFixture(t, 0)
	ctx := context.Background()

	// A named trick for 441 already exists: saving the pattern reuses it.
	name := "shower"
	named441, err := f.tricks.Create(ctx, f.owner.ID, newTestUUID(t), TrickFields{Name: &name, Siteswap: "441"})
	require.NoError(t, err, "create trick")

	added, reused, err := f.lists.AddSiteswaps(ctx, f.owner.ID, f.list.ID, []string{"531", "441", "531", "3"})
	require.NoError(t, err, "AddSiteswaps")
	assert.Len(t, reused, 1)
	assert.Equal(t, "441", reused[0].Siteswap)
	assert.Equal(t, named441.ID, reused[0].Trick.ID)
	require.Equal(t, 3, added)
	entries, err := f.lists.Entries(ctx, f.owner.ID, f.list.ID)
	require.NoError(t, err, "Entries")
	var got []string
	for _, e := range entries {
		got = append(got, e.Trick.Siteswap)
	}
	want := []string{"531", "441", "3"}
	require.Equal(t, want, got)
	assert.Equal(t, named441.ID, entries[1].Trick.ID)
	assert.False(t, entries[0].Trick.Name.Valid, "created trick = %+v, want siteswap-only with 3 props", entries[0].Trick.Trick)
	assert.True(t, entries[0].Trick.NumProps.Valid, "created trick = %+v, want siteswap-only with 3 props", entries[0].Trick.Trick)
	assert.EqualValues(t, 3, entries[0].Trick.NumProps.Int16, "created trick = %+v, want siteswap-only with 3 props", entries[0].Trick.Trick)

	// A second save only appends what's missing.
	added, _, err = f.lists.AddSiteswaps(ctx, f.owner.ID, f.list.ID, []string{"3", "51"})
	require.NoError(t, err, "AddSiteswaps again")
	assert.Equal(t, 1, added)

	// An invalid pattern fails the whole batch.
	_, _, err = f.lists.AddSiteswaps(ctx, f.owner.ID, f.list.ID, []string{"423", "54"})
	require.ErrorIs(t, err, ErrInvalidSiteswap)
	entries, _ = f.lists.Entries(ctx, f.owner.ID, f.list.ID)
	assert.Len(t, entries, 4)

	// Someone else can't add to the list.
	other := createTestUser(t, f.q)
	_, _, err = f.lists.AddSiteswaps(ctx, other.ID, f.list.ID, []string{"3"})
	require.ErrorIs(t, err, ErrNotFound)
}

func TestListService_CreateWithSiteswapsIsAllOrNothing(t *testing.T) {
	f := newListFixture(t, 0)
	ctx := context.Background()
	fields := ListFields{Name: "generated", Visibility: dbgen.ListVisibilityPrivate}

	// An invalid pattern leaves no list behind.
	failed := newTestUUID(t)
	_, _, err := f.lists.CreateWithSiteswaps(ctx, f.owner.ID, failed, fields, []string{"531", "54"})
	require.ErrorIs(t, err, ErrInvalidSiteswap)
	_, err = f.lists.GetReadable(ctx, f.owner.ID, failed)
	require.ErrorIs(t, err, ErrNotFound, "the list of a failed save")
	library := must.OK(f.lists.Library(ctx, f.owner.ID))(t, "Library")
	assert.Len(t, library, 1, "only the fixture's list")

	// A good batch creates the list with the patterns on it, in order.
	id := newTestUUID(t)
	added, _, err := f.lists.CreateWithSiteswaps(ctx, f.owner.ID, id, fields, []string{"531", "441", "531"})
	require.NoError(t, err, "CreateWithSiteswaps")
	assert.Equal(t, 2, added)
	view := must.OK(f.lists.GetReadable(ctx, f.owner.ID, id))(t, "GetReadable")
	assert.Equal(t, "generated", view.Name)
	entries := must.OK(f.lists.Entries(ctx, f.owner.ID, id))(t, "Entries")
	var got []string
	for _, e := range entries {
		got = append(got, e.Trick.Siteswap)
	}
	assert.Equal(t, []string{"531", "441"}, got)

	// The list's fields are checked as Create checks them.
	_, _, err = f.lists.CreateWithSiteswaps(ctx, f.owner.ID, newTestUUID(t),
		ListFields{Name: "bad icon", Icon: &[]string{"no-such-icon"}[0], Visibility: dbgen.ListVisibilityPrivate}, []string{"3"})
	require.ErrorIs(t, err, ErrInvalidIcon)
}

func TestListService_FollowForkDiscover(t *testing.T) {
	f := newListFixture(t, 3)
	ctx := context.Background()
	reader := createTestUser(t, f.q)

	// A private list can't be followed, forked, or discovered by others.
	err := f.lists.Follow(ctx, reader.ID, f.list.ID)
	require.ErrorIs(t, err, ErrNotFound)
	_, err = f.lists.Fork(ctx, reader.ID, f.list.ID, newTestUUID(t))
	require.ErrorIs(t, err, ErrNotFound)
	public := dbgen.ListVisibilityPublic
	must.OK(f.lists.Update(ctx, f.owner.ID, f.list.ID, ListPatch{Visibility: &public}))(t, "make public")

	// Discover finds it by name for others, never for its owner.
	page, total, err := f.lists.Discover(ctx, reader.ID, DiscoverParams{Search: f.list.Name, Sort: SortPopular, Limit: 10})
	require.NoError(t, err)
	require.EqualValues(t, 1, total, "Discover = %d lists (total %d), %v; want just the public list", len(page), total, err)
	require.Len(t, page, 1, "Discover = %d lists (total %d), %v; want just the public list", len(page), total, err)
	require.Equal(t, f.list.ID, page[0].ID, "Discover = %d lists (total %d), %v; want just the public list", len(page), total, err)
	own, _, _ := f.lists.Discover(ctx, f.owner.ID, DiscoverParams{Search: f.list.Name, Sort: SortPopular, Limit: 10})
	assert.Empty(t, own, "owner discovers their own list")

	// Following puts it in the reader's library, once.
	err = f.lists.Follow(ctx, f.owner.ID, f.list.ID)
	require.ErrorIs(t, err, ErrOwnList)
	for range 2 {
		require.NoError(t, f.lists.Follow(ctx, reader.ID, f.list.ID), "Follow")
	}
	inLibrary := func(user pgtype.UUID) *ListView {
		lib := must.OK(f.lists.Library(ctx, user))(t, "Library")
		for i := range lib {
			if lib[i].ID == f.list.ID {
				return &lib[i]
			}
		}
		return nil
	}
	v := inLibrary(reader.ID)
	require.NotNil(t, v)
	require.True(t, v.Following)
	require.EqualValues(t, 1, v.FollowerCount)

	// Forking copies the items in order into a private list of the reader's.
	fork, err := f.lists.Fork(ctx, reader.ID, f.list.ID, newTestUUID(t))
	require.NoError(t, err, "Fork")
	assert.Equal(t, reader.ID, fork.UserID, "fork = %+v, want the reader's private copy of %v", fork, f.list.ID)
	assert.Equal(t, dbgen.ListVisibilityPrivate, fork.Visibility, "fork = %+v, want the reader's private copy of %v", fork, f.list.ID)
	assert.Equal(t, f.list.ID, fork.ForkedFromID)
	entries, err := f.lists.Entries(ctx, reader.ID, fork.ID)
	require.NoError(t, err, "fork entries")
	require.Len(t, entries, 3)
	require.Equal(t, f.items[0].ID, entries[0].Trick.ID, "fork entries = %d, want the 3 items in order", len(entries))
	require.Equal(t, f.items[2].ID, entries[2].Trick.ID, "fork entries = %d, want the 3 items in order", len(entries))
	source, err := f.lists.GetReadable(ctx, reader.ID, f.list.ID)
	require.NoError(t, err)
	assert.EqualValues(t, 1, source.ForkCount, "source fork count = %d, %v; want 1", source.ForkCount, err)
	forkView, err := f.lists.GetReadable(ctx, reader.ID, fork.ID)
	require.NoError(t, err)
	assert.Equal(t, f.list.Name, forkView.ForkedFromName, "fork's source name = %q, %v; want %q", forkView.ForkedFromName, err, f.list.Name)

	// Going private hides it from followers; unfollowing still works.
	private := dbgen.ListVisibilityPrivate
	must.OK(f.lists.Update(ctx, f.owner.ID, f.list.ID, ListPatch{Visibility: &private}))(t, "make private")
	v = inLibrary(reader.ID)
	assert.Nil(t, v, "a list gone private is still in the follower's library")
	forkView, _ = f.lists.GetReadable(ctx, reader.ID, fork.ID)
	assert.Empty(t, forkView.ForkedFromName)
	require.NoError(t, f.lists.Unfollow(ctx, reader.ID, f.list.ID), "Unfollow")
}

func TestListService_DiscoverIncludesBuiltInListsFirst(t *testing.T) {
	f := newListFixture(t, 1)
	ctx := context.Background()
	public := dbgen.ListVisibilityPublic
	must.OK(f.lists.Update(ctx, f.owner.ID, f.list.ID, ListPatch{Visibility: &public}))(t, "make public")
	id := newTestUUID(t)
	system := must.OK(f.q.CreateUser(ctx, dbgen.CreateUserParams{
		ID: id, Email: pgtype.Text{String: fmt.Sprintf("%x@system.test", id.Bytes), Valid: true},
		Username: fmt.Sprintf("s%x", id.Bytes[8:]), IsSystem: true,
	}))(t, "system user")
	builtIn := must.OK(f.lists.Create(ctx, system.ID, newTestUUID(t), ListFields{Name: f.list.Name + " built in", Visibility: dbgen.ListVisibilityPublic}))(t, "built-in list")
	reader := createTestUser(t, f.q)
	// The user's list is the more popular one, and still comes second.
	require.NoError(t, f.lists.Follow(ctx, reader.ID, f.list.ID))

	page, total, err := f.lists.Discover(ctx, createTestUser(t, f.q).ID, DiscoverParams{Search: f.list.Name, Sort: SortPopular, Limit: 10})
	require.NoError(t, err)
	require.EqualValues(t, 2, total)
	require.Len(t, page, 2)
	assert.Equal(t, builtIn.ID, page[0].ID, "built-in lists come first")
	assert.True(t, page[0].BuiltIn)
	assert.Equal(t, f.list.ID, page[1].ID)
}

func TestListService_OwnerProfileOnlyWhenPublic(t *testing.T) {
	f := newListFixture(t, 1)
	ctx := context.Background()
	reader := createTestUser(t, f.q)
	public := dbgen.ListVisibilityPublic
	must.OK(f.lists.Update(ctx, f.owner.ID, f.list.ID, ListPatch{Visibility: &public}))(t, "make public")
	must.OK(f.q.PutUserProfile(ctx, dbgen.PutUserProfileParams{UserID: f.owner.ID, PictureUrl: "data:image/webp;base64,AA", Links: []string{}}))(t, "profile")

	view := must.OK(f.lists.GetReadable(ctx, reader.ID, f.list.ID))(t, "private profile")
	assert.Equal(t, f.owner.Username, view.OwnerName)
	assert.False(t, view.OwnerProfilePublic)
	assert.Empty(t, view.OwnerPictureURL, "a private profile's picture stays private")

	must.OK(f.q.SetProfileVisibility(ctx, dbgen.SetProfileVisibilityParams{UserID: f.owner.ID, Public: true}))(t, "go public")
	view = must.OK(f.lists.GetReadable(ctx, reader.ID, f.list.ID))(t, "public profile")
	assert.True(t, view.OwnerProfilePublic)
	assert.Equal(t, "data:image/webp;base64,AA", view.OwnerPictureURL)
}

func TestListService_DiscoverSignedOut(t *testing.T) {
	f := newListFixture(t, 1)
	ctx := context.Background()
	public := dbgen.ListVisibilityPublic
	must.OK(f.lists.Update(ctx, f.owner.ID, f.list.ID, ListPatch{Visibility: &public}))(t, "make public")

	page, total, err := f.lists.Discover(ctx, pgtype.UUID{}, DiscoverParams{Search: f.list.Name, Sort: SortPopular, Limit: 10})
	require.NoError(t, err)
	assert.EqualValues(t, 1, total, "a signed-out visitor sees public lists too")
	require.Len(t, page, 1)
	assert.Equal(t, f.list.ID, page[0].ID)
}

func TestListService_DiscoverOneOwner(t *testing.T) {
	f := newListFixture(t, 1)
	ctx := context.Background()
	public := dbgen.ListVisibilityPublic
	must.OK(f.lists.Update(ctx, f.owner.ID, f.list.ID, ListPatch{Visibility: &public}))(t, "make public")
	other := createTestUser(t, f.q)
	must.OK(f.lists.Create(ctx, other.ID, newTestUUID(t), ListFields{Name: "someone else's", Visibility: dbgen.ListVisibilityPublic}))(t, "other list")
	must.OK(f.lists.Create(ctx, f.owner.ID, newTestUUID(t), ListFields{Name: "private", Visibility: dbgen.ListVisibilityPrivate}))(t, "private list")

	for _, viewer := range []pgtype.UUID{{}, other.ID, f.owner.ID} {
		page, total, err := f.lists.Discover(ctx, viewer, DiscoverParams{Owner: f.owner.Username, Sort: SortRecent, Limit: 10})
		require.NoError(t, err)
		assert.EqualValues(t, 1, total, "viewer %v: only the owner's public list, their own view included", viewer)
		require.Len(t, page, 1)
		assert.Equal(t, f.list.ID, page[0].ID)
	}
}
