package service

import (
	"context"
	"errors"
	"slices"
	"testing"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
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
	var err error
	f.list, err = f.lists.Create(ctx, f.owner.ID, newTestUUID(t), ListFields{Name: uniqueName(t, "list"), Visibility: dbgen.ListVisibilityPrivate})
	if err != nil {
		t.Fatalf("create list: %v", err)
	}
	for range n {
		trick, err := f.tricks.Create(ctx, f.owner.ID, newTestUUID(t), named(uniqueName(t, "trick")))
		if err != nil {
			t.Fatalf("create trick: %v", err)
		}
		if err := f.lists.AddTrick(ctx, f.owner.ID, f.list.ID, trick.ID); err != nil {
			t.Fatalf("AddTrick: %v", err)
		}
		f.items = append(f.items, trick)
	}
	return f
}

// order returns the list's trick ids and positions, in list order.
func (f listFixture) order(t *testing.T) ([]pgtype.UUID, []string) {
	t.Helper()
	entries, err := f.lists.Entries(context.Background(), f.owner.ID, f.list.ID)
	if err != nil {
		t.Fatalf("Entries: %v", err)
	}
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

	if err := f.lists.AddTrick(ctx, f.owner.ID, f.list.ID, f.items[0].ID); err != nil {
		t.Fatalf("re-adding a member: %v", err)
	}
	ids, _ := f.order(t)
	want := []pgtype.UUID{f.items[0].ID, f.items[1].ID, f.items[2].ID}
	if !equalIDs(ids, want) {
		t.Fatalf("order after re-add = %v, want %v (re-adding must not move or duplicate)", ids, want)
	}

	// Removing and re-adding puts it at the end.
	if err := f.lists.RemoveTrick(ctx, f.owner.ID, f.list.ID, f.items[0].ID); err != nil {
		t.Fatalf("RemoveTrick: %v", err)
	}
	if err := f.lists.AddTrick(ctx, f.owner.ID, f.list.ID, f.items[0].ID); err != nil {
		t.Fatalf("AddTrick after remove: %v", err)
	}
	ids, _ = f.order(t)
	want = []pgtype.UUID{f.items[1].ID, f.items[2].ID, f.items[0].ID}
	if !equalIDs(ids, want) {
		t.Fatalf("order after remove+add = %v, want %v", ids, want)
	}
}

func TestListService_MoveByNeighbours(t *testing.T) {
	f := newListFixture(t, 4)
	ctx := context.Background()
	a, b, c, d := f.items[0].ID, f.items[1].ID, f.items[2].ID, f.items[3].ID
	_, pos := f.order(t)

	// Move d between a and b.
	if _, err := f.lists.Move(ctx, f.owner.ID, f.list.ID, d, &pos[0], &pos[1]); err != nil {
		t.Fatalf("Move: %v", err)
	}
	ids, pos := f.order(t)
	if want := []pgtype.UUID{a, d, b, c}; !equalIDs(ids, want) {
		t.Fatalf("order = %v, want %v", ids, want)
	}

	// Move a to the end.
	if _, err := f.lists.Move(ctx, f.owner.ID, f.list.ID, a, &pos[3], nil); err != nil {
		t.Fatalf("Move to end: %v", err)
	}
	ids, pos = f.order(t)
	if want := []pgtype.UUID{d, b, c, a}; !equalIDs(ids, want) {
		t.Fatalf("order = %v, want %v", ids, want)
	}

	// Neighbours that no longer bracket a gap fail loudly instead of
	// landing somewhere unexpected: d and c aren't adjacent any more.
	if _, err := f.lists.Move(ctx, f.owner.ID, f.list.ID, a, &pos[0], &pos[2]); !errors.Is(err, ErrStaleNeighbours) {
		t.Errorf("Move with non-adjacent neighbours = %v, want ErrStaleNeighbours", err)
	}
	stale := "0"
	if _, err := f.lists.Move(ctx, f.owner.ID, f.list.ID, a, &stale, nil); !errors.Is(err, ErrStaleNeighbours) {
		t.Errorf("Move after an unknown key = %v, want ErrStaleNeighbours", err)
	}
	if _, err := f.lists.Move(ctx, f.owner.ID, f.list.ID, newTestUUID(t), nil, &pos[0]); !errors.Is(err, ErrNotFound) {
		t.Errorf("Move of a non-member = %v, want ErrNotFound", err)
	}
}

func TestListService_MoveRebalancesWhenExhausted(t *testing.T) {
	f := newListFixture(t, 3)
	ctx := context.Background()

	// Repeatedly moving the last item to the front eats the head's key
	// budget (see fracindex's package doc) until a rebalance kicks in.
	for i := range 80 {
		ids, pos := f.order(t)
		last := ids[len(ids)-1]
		if _, err := f.lists.Move(ctx, f.owner.ID, f.list.ID, last, nil, &pos[0]); err != nil {
			t.Fatalf("move %d: %v", i, err)
		}
		got, _ := f.order(t)
		want := append([]pgtype.UUID{last}, ids[:len(ids)-1]...)
		if !equalIDs(got, want) {
			t.Fatalf("move %d: order = %v, want %v", i, got, want)
		}
	}
}

func TestListService_VisibilityAndOwnership(t *testing.T) {
	f := newListFixture(t, 1)
	ctx := context.Background()
	other := createTestUser(t, f.q)

	// Someone else's private list doesn't exist as far as other knows.
	if _, err := f.lists.GetReadable(ctx, other.ID, f.list.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("GetReadable of another's private list = %v, want ErrNotFound", err)
	}
	if _, err := f.lists.Entries(ctx, other.ID, f.list.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("Entries of another's private list = %v, want ErrNotFound", err)
	}

	public := dbgen.ListVisibilityPublic
	if _, err := f.lists.Update(ctx, f.owner.ID, f.list.ID, ListPatch{Visibility: &public}); err != nil {
		t.Fatalf("make public: %v", err)
	}
	entries, err := f.lists.Entries(ctx, other.ID, f.list.ID)
	if err != nil || len(entries) != 1 {
		t.Fatalf("Entries of a public list = %v, %v; want its one item", entries, err)
	}
	discovered, _, err := f.lists.Discover(ctx, other.ID, DiscoverParams{Search: f.list.Name, Sort: SortRecent, Limit: 10})
	if err != nil {
		t.Fatalf("Discover: %v", err)
	}
	if !containsList(discovered, f.list.ID) {
		t.Error("a public list should be discoverable by everyone")
	}

	// Read-only to everyone but the owner.
	if _, err := f.lists.Update(ctx, other.ID, f.list.ID, ListPatch{Name: ptr("mine now")}); !errors.Is(err, ErrForbidden) {
		t.Errorf("Update by a non-owner = %v, want ErrForbidden", err)
	}
	if err := f.lists.Delete(ctx, other.ID, f.list.ID); !errors.Is(err, ErrForbidden) {
		t.Errorf("Delete by a non-owner = %v, want ErrForbidden", err)
	}
	if err := f.lists.AddTrick(ctx, other.ID, f.list.ID, f.items[0].ID); !errors.Is(err, ErrForbidden) {
		t.Errorf("AddTrick by a non-owner = %v, want ErrForbidden", err)
	}
	if _, err := f.lists.Move(ctx, other.ID, f.list.ID, f.items[0].ID, nil, nil); !errors.Is(err, ErrForbidden) {
		t.Errorf("Move by a non-owner = %v, want ErrForbidden", err)
	}

	// Adding someone else's unreadable trick to your own list doesn't
	// work either, so a list can't be used to smuggle in access.
	hidden, err := f.tricks.Create(ctx, f.owner.ID, newTestUUID(t), named(uniqueName(t, "hidden")))
	if err != nil {
		t.Fatalf("create hidden trick: %v", err)
	}
	mine, err := f.lists.Create(ctx, other.ID, newTestUUID(t), ListFields{Name: uniqueName(t, "list"), Visibility: dbgen.ListVisibilityPrivate})
	if err != nil {
		t.Fatalf("create other's list: %v", err)
	}
	if err := f.lists.AddTrick(ctx, other.ID, mine.ID, hidden.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("AddTrick of an unreadable trick = %v, want ErrNotFound", err)
	}
	// ... but a readable one (from the public list) can be saved.
	if err := f.lists.AddTrick(ctx, other.ID, mine.ID, f.items[0].ID); err != nil {
		t.Errorf("AddTrick of a readable trick: %v", err)
	}
}

func TestListService_PatchKeepsUnsetFields(t *testing.T) {
	q, pool := newTestDB(t)
	lists := NewListService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)

	list, err := lists.Create(ctx, owner.ID, newTestUUID(t), ListFields{
		Name: uniqueName(t, "list"), Description: ptr("warmups"), Icon: ptr("Fire"), Visibility: dbgen.ListVisibilityPrivate,
	})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	renamed, err := lists.Update(ctx, owner.ID, list.ID, ListPatch{Name: ptr("renamed")})
	if err != nil {
		t.Fatalf("rename: %v", err)
	}
	if renamed.Name != "renamed" || renamed.Description.String != "warmups" || renamed.Icon.String != "Fire" {
		t.Errorf("rename should keep icon and description, got %+v", renamed)
	}

	cleared, err := lists.Update(ctx, owner.ID, list.ID, ListPatch{Description: ptr("")})
	if err != nil {
		t.Fatalf("clear description: %v", err)
	}
	if cleared.Description.Valid || cleared.Icon.String != "Fire" {
		t.Errorf("an empty description should clear it and nothing else, got %+v", cleared)
	}
}

func TestListService_ContainingAndDeletedTricks(t *testing.T) {
	f := newListFixture(t, 2)
	ctx := context.Background()

	containing, err := f.lists.Containing(ctx, f.owner.ID, f.items[0].ID)
	if err != nil {
		t.Fatalf("Containing: %v", err)
	}
	if len(containing) != 1 || containing[0] != f.list.ID {
		t.Errorf("Containing = %v, want [%v]", containing, f.list.ID)
	}

	// A deleted trick drops off its lists.
	if err := f.tricks.Delete(ctx, f.owner.ID, f.items[0].ID); err != nil {
		t.Fatalf("delete trick: %v", err)
	}
	ids, _ := f.order(t)
	if !equalIDs(ids, []pgtype.UUID{f.items[1].ID}) {
		t.Errorf("entries after deleting a trick = %v, want only the survivor", ids)
	}
	view, err := f.lists.GetReadable(ctx, f.owner.ID, f.list.ID)
	if err != nil {
		t.Fatalf("GetReadable: %v", err)
	}
	if view.ItemCount != 1 {
		t.Errorf("ItemCount = %d, want 1", view.ItemCount)
	}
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
		if got := adjacent(order, c.after, c.before); got != c.want {
			t.Errorf("adjacent(%v, %v) = %v, want %v", deref(c.after), deref(c.before), got, c.want)
		}
	}
	if !adjacent(nil, nil, nil) {
		t.Error("an empty list's only gap is (start, end)")
	}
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
	name := uniqueName(t, "shower")
	named441, err := f.tricks.Create(ctx, f.owner.ID, newTestUUID(t), TrickFields{Name: &name, Siteswap: "441"})
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}

	added, reused, err := f.lists.AddSiteswaps(ctx, f.owner.ID, f.list.ID, []string{"531", "441", "531", "3"})
	if err != nil {
		t.Fatalf("AddSiteswaps: %v", err)
	}
	if len(reused) != 1 || reused[0].Siteswap != "441" || reused[0].Trick.ID != named441.ID {
		t.Errorf("reused = %+v, want the named 441 only", reused)
	}
	if added != 3 {
		t.Fatalf("added = %d, want 3 (the repeated 531 is skipped)", added)
	}
	entries, err := f.lists.Entries(ctx, f.owner.ID, f.list.ID)
	if err != nil {
		t.Fatalf("Entries: %v", err)
	}
	var got []string
	for _, e := range entries {
		got = append(got, e.Trick.Siteswap)
	}
	if want := []string{"531", "441", "3"}; !slices.Equal(got, want) {
		t.Fatalf("list order = %v, want %v", got, want)
	}
	if entries[1].Trick.ID != named441.ID {
		t.Errorf("441 should reuse the existing trick %v, got %v", named441.ID, entries[1].Trick.ID)
	}
	if entries[0].Trick.Name.Valid || !entries[0].Trick.NumProps.Valid || entries[0].Trick.NumProps.Int16 != 3 {
		t.Errorf("created trick = %+v, want siteswap-only with 3 props", entries[0].Trick.Trick)
	}

	// A second save only appends what's missing.
	added, _, err = f.lists.AddSiteswaps(ctx, f.owner.ID, f.list.ID, []string{"3", "51"})
	if err != nil {
		t.Fatalf("AddSiteswaps again: %v", err)
	}
	if added != 1 {
		t.Errorf("second added = %d, want 1", added)
	}

	// An invalid pattern fails the whole batch.
	if _, _, err := f.lists.AddSiteswaps(ctx, f.owner.ID, f.list.ID, []string{"423", "54"}); !errors.Is(err, ErrInvalidSiteswap) {
		t.Fatalf("invalid batch err = %v, want ErrInvalidSiteswap", err)
	}
	if entries, _ := f.lists.Entries(ctx, f.owner.ID, f.list.ID); len(entries) != 4 {
		t.Errorf("after failed batch the list has %d entries, want 4", len(entries))
	}

	// Someone else can't add to the list.
	other := createTestUser(t, f.q)
	if _, _, err := f.lists.AddSiteswaps(ctx, other.ID, f.list.ID, []string{"3"}); !errors.Is(err, ErrNotFound) {
		t.Errorf("other user's add err = %v, want ErrNotFound", err)
	}
}

func TestListService_FollowForkDiscover(t *testing.T) {
	f := newListFixture(t, 3)
	ctx := context.Background()
	reader := createTestUser(t, f.q)

	// A private list can't be followed, forked, or discovered by others.
	if err := f.lists.Follow(ctx, reader.ID, f.list.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("follow private: err = %v, want ErrNotFound", err)
	}
	if _, err := f.lists.Fork(ctx, reader.ID, f.list.ID, newTestUUID(t)); !errors.Is(err, ErrNotFound) {
		t.Fatalf("fork private: err = %v, want ErrNotFound", err)
	}
	public := dbgen.ListVisibilityPublic
	if _, err := f.lists.Update(ctx, f.owner.ID, f.list.ID, ListPatch{Visibility: &public}); err != nil {
		t.Fatalf("make public: %v", err)
	}

	// Discover finds it by name for others, never for its owner.
	page, total, err := f.lists.Discover(ctx, reader.ID, DiscoverParams{Search: f.list.Name, Sort: SortPopular, Limit: 10})
	if err != nil || total != 1 || len(page) != 1 || page[0].ID != f.list.ID {
		t.Fatalf("Discover = %d lists (total %d), %v; want just the public list", len(page), total, err)
	}
	if own, _, _ := f.lists.Discover(ctx, f.owner.ID, DiscoverParams{Search: f.list.Name, Sort: SortPopular, Limit: 10}); len(own) != 0 {
		t.Errorf("owner discovers their own list")
	}

	// Following puts it in the reader's library, once.
	if err := f.lists.Follow(ctx, f.owner.ID, f.list.ID); !errors.Is(err, ErrOwnList) {
		t.Errorf("follow own: err = %v, want ErrOwnList", err)
	}
	for range 2 {
		if err := f.lists.Follow(ctx, reader.ID, f.list.ID); err != nil {
			t.Fatalf("Follow: %v", err)
		}
	}
	inLibrary := func(user pgtype.UUID) *ListView {
		lib, err := f.lists.Library(ctx, user)
		if err != nil {
			t.Fatalf("Library: %v", err)
		}
		for i := range lib {
			if lib[i].ID == f.list.ID {
				return &lib[i]
			}
		}
		return nil
	}
	if v := inLibrary(reader.ID); v == nil || !v.Following || v.FollowerCount != 1 {
		t.Fatalf("reader's library entry = %+v, want followed with 1 follower", v)
	}

	// Forking copies the items in order into a private list of the reader's.
	fork, err := f.lists.Fork(ctx, reader.ID, f.list.ID, newTestUUID(t))
	if err != nil {
		t.Fatalf("Fork: %v", err)
	}
	if fork.UserID != reader.ID || fork.Visibility != dbgen.ListVisibilityPrivate || fork.ForkedFromID != f.list.ID {
		t.Errorf("fork = %+v, want the reader's private copy of %v", fork, f.list.ID)
	}
	entries, err := f.lists.Entries(ctx, reader.ID, fork.ID)
	if err != nil {
		t.Fatalf("fork entries: %v", err)
	}
	if len(entries) != 3 || entries[0].Trick.ID != f.items[0].ID || entries[2].Trick.ID != f.items[2].ID {
		t.Fatalf("fork entries = %d, want the 3 items in order", len(entries))
	}
	source, err := f.lists.GetReadable(ctx, reader.ID, f.list.ID)
	if err != nil || source.ForkCount != 1 {
		t.Errorf("source fork count = %d, %v; want 1", source.ForkCount, err)
	}
	forkView, err := f.lists.GetReadable(ctx, reader.ID, fork.ID)
	if err != nil || forkView.ForkedFromName != f.list.Name {
		t.Errorf("fork's source name = %q, %v; want %q", forkView.ForkedFromName, err, f.list.Name)
	}

	// Going private hides it from followers; unfollowing still works.
	private := dbgen.ListVisibilityPrivate
	if _, err := f.lists.Update(ctx, f.owner.ID, f.list.ID, ListPatch{Visibility: &private}); err != nil {
		t.Fatalf("make private: %v", err)
	}
	if v := inLibrary(reader.ID); v != nil {
		t.Errorf("a list gone private is still in the follower's library")
	}
	if forkView, _ := f.lists.GetReadable(ctx, reader.ID, fork.ID); forkView.ForkedFromName != "" {
		t.Errorf("fork still names a source that went private: %q", forkView.ForkedFromName)
	}
	if err := f.lists.Unfollow(ctx, reader.ID, f.list.ID); err != nil {
		t.Errorf("Unfollow: %v", err)
	}
}
