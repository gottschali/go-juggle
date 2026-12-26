package service

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/fracindex"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/rivo/uniseg"
)

// ErrStaleNeighbours is returned by ListService.Move when the neighbours
// the client saw no longer bracket a gap in the list, and by SetOrder when
// the current order differs from the client's or the new order does not
// match the list's items. The client should refetch and retry.
var ErrStaleNeighbours = errors.New("list: neighbours no longer adjacent")

// ErrOwnList is returned for following one's own list: it's in the
// library already.
var ErrOwnList = errors.New("that list is your own")

// ErrListNotPublic is returned for following a list shared only by link:
// the library lists public ones, so a follow would go nowhere visible.
var ErrListNotPublic = errors.New("only a public list can be followed")

// ErrInvalidIcon is returned for a list icon that is neither a Phosphor
// icon name nor a single character or emoji.
var ErrInvalidIcon = errors.New("a list icon is an icon name or a single character or emoji")

// checkIcon validates a list's icon: the name of one of the icons the
// frontend offers (an unknown name falls back to a default there), or a
// single grapheme cluster, which is shown as it is -- one emoji or
// character, however many code points it takes.
func checkIcon(icon string) error {
	if uniseg.GraphemeClusterCount(icon) == 1 && len(icon) <= 32 {
		return nil
	}
	if len(icon) > 64 {
		return ErrInvalidIcon
	}
	for i := 0; i < len(icon); i++ {
		switch c := icon[i]; {
		case c >= 'a' && c <= 'z', c >= 'A' && c <= 'Z', c >= '0' && c <= '9':
		default:
			return ErrInvalidIcon
		}
	}
	return nil
}

// ListService wraps trick lists: the user's own (private or public) and
// the built-in ones, which are public lists owned by the system account.
// Anyone can read a public list; only its owner can change it.
type ListService struct {
	q      *dbgen.Queries
	db     TxBeginner
	tricks *TrickService
	goals  *GoalService
}

// NewListService constructs a ListService. db is used to rebalance a
// list's positions atomically.
func NewListService(q *dbgen.Queries, db TxBeginner) *ListService {
	return &ListService{q: q, db: db, tricks: NewTrickService(q, db), goals: NewGoalService(q)}
}

// ListView is a list plus what the API shows alongside it, from the
// viewing user's point of view.
type ListView struct {
	dbgen.TrickList
	BuiltIn       bool
	ItemCount     int64
	Following     bool
	FollowerCount int64
	ForkCount     int64
	// ForkedFromName is the source list's name, "" when it isn't a fork
	// or the viewer can no longer read the source.
	ForkedFromName string
	// OwnerName is the list owner's username, shown on a list someone
	// else shared.
	OwnerName string
	// OwnerProfilePublic is whether the owner's profile is public, and so
	// whether to link it; OwnerPictureURL is its picture then, else "".
	OwnerProfilePublic bool
	OwnerPictureURL    string
	// Goals are the goals on the list's items, with their progress, in
	// the order they were set. Goals belong to the list owner, who always
	// sees them; others see them on a link-shared list, not a public one.
	Goals []GoalView
	// Completion summarises Goals; its Goals count is 0 for a list with
	// none, which is also how "not loaded" reads.
	Completion GoalCompletion
}

// withGoals attaches a list's goals and completion, reading the owner's
// progress on each.
func (s *ListService) withGoals(ctx context.Context, viewer pgtype.UUID, view ListView) (ListView, error) {
	if view.Visibility == dbgen.ListVisibilityPublic && view.UserID != viewer {
		return view, nil
	}
	goals, err := s.goals.ListByTrickList(ctx, viewer, view.ID)
	if err != nil {
		return ListView{}, err
	}
	views, err := s.goals.WithProgress(ctx, view.UserID, goals)
	if err != nil {
		return ListView{}, err
	}
	view.Goals = views
	view.Completion = goalCompletion(views)
	return view, nil
}

// DiscoverSort orders Discover's results.
type DiscoverSort string

// The orders Discover supports.
const (
	SortPopular DiscoverSort = "popular"
	SortRecent  DiscoverSort = "recent"
)

// DiscoverParams pages through other users' public lists.
type DiscoverParams struct {
	Search string
	// Owner, a username, narrows the lists to that user's public ones,
	// the viewer's own included: what a profile shows. "" for everyone's.
	Owner  string
	Sort   DiscoverSort
	Limit  int32
	Offset int32
}

// ListFields is a new list's metadata.
type ListFields struct {
	Name        string
	Description *string
	Icon        *string
	Visibility  dbgen.ListVisibility
	// Prop is what the list's tricks are done with, unless a trick says so
	// itself; nil for anything.
	Prop *dbgen.PropKind
}

// ListPatch edits a list: nil leaves a field as it is, and an empty
// Description, Icon or Prop clears it.
type ListPatch struct {
	Name          *string
	Description   *string
	Icon          *string
	Visibility    *dbgen.ListVisibility
	Prop          *dbgen.PropKind
	HeaderMediaID *pgtype.UUID
}

// ListEntry is one item of a list, in list order, with the goals set on
// it.
type ListEntry struct {
	ID       pgtype.UUID
	Kind     dbgen.ListItemKind
	Position string
	// Note is the item's text: a note item's whole content, or what the
	// list says about its trick ("" for nothing).
	Note string
	// CreatedAt is when the item was put on the list.
	CreatedAt time.Time
	// LastPracticedAt is when the viewer last logged this trick.
	LastPracticedAt pgtype.Timestamptz
	// Trick is a trick item's trick; zero for a note.
	Trick TrickView
	// Goals are the list owner's goals on this item's trick that belong
	// to this list, oldest first.
	Goals []GoalView
}

// Create adds a list owned by owner.
func (s *ListService) Create(ctx context.Context, owner, id pgtype.UUID, f ListFields) (dbgen.TrickList, error) {
	if err := s.checkFields(ctx, owner, f); err != nil {
		return dbgen.TrickList{}, err
	}
	return createList(ctx, s.q, owner, id, f)
}

// checkFields checks a new list's fields before it is written.
func (s *ListService) checkFields(ctx context.Context, owner pgtype.UUID, f ListFields) error {
	if f.Visibility != dbgen.ListVisibilityPrivate {
		if err := requireAccount(ctx, s.q, owner); err != nil {
			return err
		}
	}
	if icon := nonEmptyText(f.Icon); icon.Valid {
		if err := checkIcon(icon.String); err != nil {
			return err
		}
	}
	return nil
}

func createList(ctx context.Context, q *dbgen.Queries, owner, id pgtype.UUID, f ListFields) (dbgen.TrickList, error) {
	list, err := q.CreateTrickList(ctx, dbgen.CreateTrickListParams{
		ID:          id,
		UserID:      owner,
		Name:        f.Name,
		Description: nonEmptyText(f.Description),
		Icon:        nonEmptyText(f.Icon),
		Visibility:  f.Visibility,
		Prop:        nullPropKind(f.Prop),
		CreatedAt:   requiredTimestamptz(time.Now()),
		CreatedBy:   owner,
	})
	if err != nil {
		return dbgen.TrickList{}, fmt.Errorf("list: create: %w", err)
	}
	return list, nil
}

// Library lists user's own lists, the public lists they follow, and the
// built-in ones.
func (s *ListService) Library(ctx context.Context, user pgtype.UUID) ([]ListView, error) {
	rows, err := s.q.ListLibraryTrickLists(ctx, user)
	if err != nil {
		return nil, fmt.Errorf("list: library: %w", err)
	}
	views := make([]ListView, len(rows))
	for i, r := range rows {
		views[i] = ListView{
			TrickList: r.TrickList, BuiltIn: r.IsBuiltIn, ItemCount: r.ItemCount, Following: r.Following,
			FollowerCount: r.FollowerCount, ForkCount: r.ForkCount, ForkedFromName: r.ForkedFromName,
			OwnerName: r.OwnerUsername, OwnerProfilePublic: r.OwnerProfilePublic, OwnerPictureURL: r.OwnerPictureUrl,
		}
	}
	// Load goals for the user's own lists in one query.
	own, err := s.goals.ListOnLists(ctx, user)
	if err != nil {
		return nil, err
	}
	progress, err := s.goals.WithProgress(ctx, user, own)
	if err != nil {
		return nil, err
	}
	byList := map[pgtype.UUID][]GoalView{}
	for _, g := range progress {
		byList[g.TrickListID] = append(byList[g.TrickListID], g)
	}
	for i := range views {
		if views[i].UserID != user {
			continue
		}
		views[i].Goals = byList[views[i].ID]
		views[i].Completion = goalCompletion(views[i].Goals)
	}
	return views, nil
}

// Discover returns one page of other users' public lists and the total
// number matching, most popular (followers plus forks) or newest first.
func (s *ListService) Discover(ctx context.Context, user pgtype.UUID, p DiscoverParams) ([]ListView, int64, error) {
	rows, err := s.q.ListPublicTrickLists(ctx, dbgen.ListPublicTrickListsParams{
		UserID:    user,
		Search:    strings.TrimSpace(p.Search),
		Owner:     p.Owner,
		Sort:      string(p.Sort),
		RowLimit:  p.Limit,
		RowOffset: p.Offset,
	})
	if err != nil {
		return nil, 0, fmt.Errorf("list: discover: %w", err)
	}
	views := make([]ListView, len(rows))
	var total int64
	for i, r := range rows {
		views[i] = ListView{
			TrickList: r.TrickList, BuiltIn: r.IsBuiltIn, ItemCount: r.ItemCount, Following: r.Following,
			FollowerCount: r.FollowerCount, ForkCount: r.ForkCount, ForkedFromName: r.ForkedFromName,
			OwnerName: r.OwnerUsername, OwnerProfilePublic: r.OwnerProfilePublic, OwnerPictureURL: r.OwnerPictureUrl,
		}
		total = r.TotalCount
	}
	if len(rows) == 0 && p.Offset > 0 {
		// Past the last page: the window count isn't available, so ask
		// for the first page's.
		_, total, err = s.Discover(ctx, user, DiscoverParams{Search: p.Search, Owner: p.Owner, Sort: p.Sort, Limit: 1})
		if err != nil {
			return nil, 0, err
		}
	}
	return views, total, nil
}

// GetReadable fetches a list user owns, or one that is public or shared
// by link. Anyone else's private list is ErrNotFound, so its existence
// doesn't leak.
func (s *ListService) GetReadable(ctx context.Context, user, id pgtype.UUID) (ListView, error) {
	row, err := s.q.GetTrickListWithOwner(ctx, dbgen.GetTrickListWithOwnerParams{ID: id, UserID: user})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ListView{}, ErrNotFound
		}
		return ListView{}, fmt.Errorf("list: get: %w", err)
	}
	if row.TrickList.UserID != user && row.TrickList.Visibility == dbgen.ListVisibilityPrivate {
		return ListView{}, ErrNotFound
	}
	return s.withGoals(ctx, user, ListView{
		TrickList: row.TrickList, BuiltIn: row.IsBuiltIn, ItemCount: row.ItemCount, Following: row.Following,
		FollowerCount: row.FollowerCount, ForkCount: row.ForkCount, ForkedFromName: row.ForkedFromName,
		OwnerName: row.OwnerUsername, OwnerProfilePublic: row.OwnerProfilePublic, OwnerPictureURL: row.OwnerPictureUrl,
	})
}

// Follow adds someone else's public list to user's library. Following a
// list twice is a no-op.
func (s *ListService) Follow(ctx context.Context, user, id pgtype.UUID) error {
	list, err := s.readable(ctx, user, id)
	if err != nil {
		return err
	}
	if list.UserID == user {
		return ErrOwnList
	}
	if list.Visibility != dbgen.ListVisibilityPublic {
		return ErrListNotPublic
	}
	if err := s.q.FollowTrickList(ctx, dbgen.FollowTrickListParams{
		UserID: user, TrickListID: id, CreatedAt: requiredTimestamptz(time.Now()),
	}); err != nil {
		return fmt.Errorf("list: follow: %w", err)
	}
	return nil
}

// Unfollow takes a list out of user's library. Unfollowing a list they
// don't follow is a no-op, and works even after the list went private.
func (s *ListService) Unfollow(ctx context.Context, user, id pgtype.UUID) error {
	if err := s.q.UnfollowTrickList(ctx, dbgen.UnfollowTrickListParams{UserID: user, TrickListID: id}); err != nil {
		return fmt.Errorf("list: unfollow: %w", err)
	}
	return nil
}

// Fork copies a list user can read into a new private list of theirs, as
// newID: its name, description, icon, prop, and items in order. The copy holds
// the same tricks (not copies of them) and is independent from then on.
func (s *ListService) Fork(ctx context.Context, user, id, newID pgtype.UUID) (dbgen.TrickList, error) {
	src, err := s.readable(ctx, user, id)
	if err != nil {
		return dbgen.TrickList{}, err
	}
	var fork dbgen.TrickList
	err = inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		now := requiredTimestamptz(time.Now())
		fork, err = q.CreateTrickList(ctx, dbgen.CreateTrickListParams{
			ID:           newID,
			UserID:       user,
			Name:         src.Name,
			Description:  src.Description,
			Icon:         src.Icon,
			Visibility:   dbgen.ListVisibilityPrivate,
			ForkedFromID: src.ID,
			Prop:         src.Prop,
			CreatedAt:    now,
			CreatedBy:    user,
		})
		if err != nil {
			return fmt.Errorf("list: fork: %w", err)
		}
		// The items, notes included, in order, on fresh evenly spread keys.
		rows, notes, err := listItems(ctx, q, src.ID)
		if err != nil {
			return fmt.Errorf("list: fork: %w", err)
		}
		type copied struct {
			id       pgtype.UUID
			position string
			trick    pgtype.UUID
			note     pgtype.Text
		}
		items := make([]copied, 0, len(rows)+len(notes))
		for _, r := range rows {
			items = append(items, copied{r.ID, r.Position, r.Trick.ID, r.Note})
		}
		for _, n := range notes {
			items = append(items, copied{n.ID, n.Position, pgtype.UUID{}, n.Note})
		}
		slices.SortFunc(items, func(a, b copied) int { return strings.Compare(a.position, b.position) })
		copies := make(map[pgtype.UUID]pgtype.UUID, len(items))
		for i, key := range fracindex.Spread(len(items)) {
			it := items[i]
			copyID := newV7()
			copies[it.id] = copyID
			if it.trick.Valid {
				_, err = q.AddTrickListItem(ctx, dbgen.AddTrickListItemParams{
					ID: copyID, TrickListID: newID, TrickID: it.trick, Note: it.note,
					Position: key, CreatedAt: now, CreatedBy: user,
				})
			} else {
				_, err = q.AddTrickListNote(ctx, dbgen.AddTrickListNoteParams{
					ID: copyID, TrickListID: newID, Note: it.note,
					Position: key, CreatedAt: now, CreatedBy: user,
				})
			}
			if err != nil {
				return dbError("list: fork: copy item", err)
			}
		}
		// A pathway forks as a pathway, edges and all.
		if err := copyEdges(ctx, q, user, src.ID, newID, copies); err != nil {
			return fmt.Errorf("list: fork: %w", err)
		}
		if src.Mode == dbgen.ListModePathway {
			fork, err = q.SetTrickListMode(ctx, dbgen.SetTrickListModeParams{
				ID: newID, Mode: src.Mode, UpdatedAt: now, UpdatedBy: user,
			})
			if err != nil {
				return fmt.Errorf("list: fork: mode: %w", err)
			}
		}
		return nil
	})
	if err != nil {
		return dbgen.TrickList{}, err
	}
	return fork, nil
}

// Update applies a patch to a list owner owns.
func (s *ListService) Update(ctx context.Context, owner, id pgtype.UUID, p ListPatch) (dbgen.TrickList, error) {
	list, err := s.getOwned(ctx, owner, id)
	if err != nil {
		return dbgen.TrickList{}, err
	}
	params := dbgen.UpdateTrickListParams{
		ID:          id,
		Name:        list.Name,
		Description: list.Description,
		Icon:        list.Icon,
		Visibility:  list.Visibility,
		Prop:        list.Prop,
		UpdatedAt:   requiredTimestamptz(time.Now()),
		UpdatedBy:   owner,
	}
	if p.Name != nil {
		params.Name = *p.Name
	}
	if p.Description != nil {
		params.Description = nonEmptyText(p.Description)
	}
	if p.Icon != nil {
		params.Icon = nonEmptyText(p.Icon)
		if params.Icon.Valid {
			if err := checkIcon(params.Icon.String); err != nil {
				return dbgen.TrickList{}, err
			}
		}
	}
	if p.Visibility != nil {
		if *p.Visibility != dbgen.ListVisibilityPrivate {
			if err := requireAccount(ctx, s.q, owner); err != nil {
				return dbgen.TrickList{}, err
			}
		}
		params.Visibility = *p.Visibility
	}
	if p.Prop != nil {
		params.Prop = dbgen.NullPropKind{PropKind: *p.Prop, Valid: *p.Prop != ""}
	}
	if p.HeaderMediaID != nil {
		params.SetHeaderMedia = true
		params.HeaderMediaID = *p.HeaderMediaID
	}
	updated, err := s.q.UpdateTrickList(ctx, params)
	if err != nil {
		return dbgen.TrickList{}, dbError("list: update", err)
	}
	return updated, nil
}

// Delete soft-deletes a list owner owns. Its tricks stay where they are.
func (s *ListService) Delete(ctx context.Context, owner, id pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return err
	}
	if err := s.q.SoftDeleteTrickList(ctx, dbgen.SoftDeleteTrickListParams{
		ID:        id,
		DeletedAt: requiredTimestamptz(time.Now()),
		DeletedBy: owner,
	}); err != nil {
		return fmt.Errorf("list: delete: %w", err)
	}
	return nil
}

// Entries returns the tricks on a list user can read, in list order.
func (s *ListService) Entries(ctx context.Context, user, id pgtype.UUID) ([]ListEntry, error) {
	list, err := s.readable(ctx, user, id)
	if err != nil {
		return nil, err
	}
	rows, notes, err := listItems(ctx, s.q, id)
	if err != nil {
		return nil, err
	}
	tricks := make([]dbgen.Trick, len(rows))
	for i, r := range rows {
		tricks[i] = r.Trick
	}
	views, err := s.tricks.Views(ctx, tricks)
	if err != nil {
		return nil, err
	}
	listView, err := s.withGoals(ctx, user, ListView{TrickList: list})
	if err != nil {
		return nil, err
	}
	byTrick := map[pgtype.UUID][]GoalView{}
	for _, g := range listView.Goals {
		byTrick[g.TrickID] = append(byTrick[g.TrickID], g)
	}
	lastPracticed := make(map[pgtype.UUID]pgtype.Timestamptz)
	if user.Valid && len(rows) > 0 {
		recency, err := s.q.ListItemLastPracticed(ctx, dbgen.ListItemLastPracticedParams{ListID: id, UserID: user})
		if err != nil {
			return nil, fmt.Errorf("list: last practiced: %w", err)
		}
		for _, r := range recency {
			lastPracticed[r.TrickID] = r.LastPracticedAt
		}
	}
	entries := make([]ListEntry, 0, len(rows)+len(notes))
	for i, r := range rows {
		entries = append(entries, ListEntry{
			ID: r.ID, Kind: dbgen.ListItemKindTrick, Position: r.Position, Note: r.Note.String,
			CreatedAt: r.CreatedAt.Time, LastPracticedAt: lastPracticed[r.Trick.ID],
			Trick: views[i], Goals: byTrick[r.Trick.ID],
		})
	}
	for _, n := range notes {
		entries = append(entries, noteEntry(n))
	}
	// Positions are COLLATE "C" keys, which Go's byte-wise string order
	// matches, so the two sorted runs merge into the list's order.
	slices.SortFunc(entries, func(a, b ListEntry) int { return strings.Compare(a.Position, b.Position) })
	return entries, nil
}

// listItems reads a list's live trick items (with their tricks) and its
// notes, each in list order.
func listItems(ctx context.Context, q *dbgen.Queries, listID pgtype.UUID) ([]dbgen.ListTrickListEntriesRow, []dbgen.TrickListItem, error) {
	rows, err := q.ListTrickListEntries(ctx, listID)
	if err != nil {
		return nil, nil, fmt.Errorf("list: entries: %w", err)
	}
	notes, err := q.ListTrickListNotes(ctx, listID)
	if err != nil {
		return nil, nil, fmt.Errorf("list: notes: %w", err)
	}
	return rows, notes, nil
}

// Containing returns the ids of owner's lists that hold a trick owner can
// read.
func (s *ListService) Containing(ctx context.Context, owner, trickID pgtype.UUID) ([]pgtype.UUID, error) {
	if _, err := s.tricks.GetReadable(ctx, owner, trickID); err != nil {
		return nil, err
	}
	ids, err := s.q.ListTrickListsContaining(ctx, dbgen.ListTrickListsContainingParams{UserID: owner, TrickID: trickID})
	if err != nil {
		return nil, fmt.Errorf("list: containing: %w", err)
	}
	return ids, nil
}

// AddTrick appends a trick owner can read to the end of a list owner
// owns. Adding a trick that's already on the list is a no-op, so the
// operation is idempotent. For Save to list, which knows the trick and
// not the item; the list page adds items with AddItem.
func (s *ListService) AddTrick(ctx context.Context, owner, listID, trickID pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, listID); err != nil {
		return err
	}
	if _, err := s.tricks.GetReadable(ctx, owner, trickID); err != nil {
		return err
	}
	return s.inListWrite(ctx, listID, func(q *dbgen.Queries) error {
		_, err := appendListItem(ctx, q, owner, listID, newV7(), trickID, requiredTimestamptz(time.Now()))
		return err
	})
}

// ErrInvalidListItem is an item that is neither a trick nor a note with
// text in it.
var ErrInvalidListItem = errors.New("a list item is a trick, or a note with text")

// NewListItem is an item to put at the end of a list: a trick (with an
// optional note on it) or, without a trick, a note.
type NewListItem struct {
	// ID is the client's UUIDv7 for the item.
	ID pgtype.UUID
	// TrickID is the trick to put on the list; invalid for a note.
	TrickID pgtype.UUID
	Note    string
}

// AddItem appends a trick owner can read, or a note, to a list owner owns,
// and returns it as an entry (without goals). A trick already on the list
// stays where it is and comes back under its own item id.
func (s *ListService) AddItem(ctx context.Context, owner, listID pgtype.UUID, item NewListItem) (ListEntry, error) {
	if _, err := s.getOwned(ctx, owner, listID); err != nil {
		return ListEntry{}, err
	}
	var entry ListEntry
	err := s.inListWrite(ctx, listID, func(q *dbgen.Queries) (err error) {
		entry, err = s.addItem(ctx, q, owner, listID, item)
		return err
	})
	return entry, err
}

func (s *ListService) addItem(ctx context.Context, q *dbgen.Queries, owner, listID pgtype.UUID, item NewListItem) (ListEntry, error) {
	note := strings.TrimSpace(item.Note)
	now := requiredTimestamptz(time.Now())
	if !item.TrickID.Valid {
		if note == "" {
			return ListEntry{}, ErrInvalidListItem
		}
		position, err := nextListPosition(ctx, q, listID)
		if err != nil {
			return ListEntry{}, err
		}
		row, err := q.AddTrickListNote(ctx, dbgen.AddTrickListNoteParams{
			ID: item.ID, TrickListID: listID, Note: pgtype.Text{String: note, Valid: true},
			Position: position, CreatedAt: now, CreatedBy: owner,
		})
		if err != nil {
			return ListEntry{}, dbError("list: add note", err)
		}
		return noteEntry(row), nil
	}
	tricks := NewTrickService(q, s.db)
	trick, err := tricks.GetReadable(ctx, owner, item.TrickID)
	if err != nil {
		return ListEntry{}, err
	}
	row, err := appendListItem(ctx, q, owner, listID, item.ID, item.TrickID, now)
	if err != nil {
		return ListEntry{}, err
	}
	if note != "" && row.Note.String != note {
		if row, err = setListItemNote(ctx, q, owner, listID, row.ID, note); err != nil {
			return ListEntry{}, err
		}
	}
	views, err := tricks.Views(ctx, []dbgen.Trick{trick})
	if err != nil {
		return ListEntry{}, err
	}
	return ListEntry{
		ID: row.ID, Kind: row.Kind, Position: row.Position, Note: row.Note.String,
		CreatedAt: row.CreatedAt.Time, Trick: views[0],
	}, nil
}

// noteEntry is a note item as an entry.
func noteEntry(row dbgen.TrickListItem) ListEntry {
	return ListEntry{ID: row.ID, Kind: row.Kind, Position: row.Position, Note: row.Note.String, CreatedAt: row.CreatedAt.Time}
}

// SetNote changes the note of an item on a list owner owns: a note item's
// text, which can't be empty, or a trick item's note, which "" clears.
func (s *ListService) SetNote(ctx context.Context, owner, listID, itemID pgtype.UUID, note string) error {
	if _, err := s.getOwned(ctx, owner, listID); err != nil {
		return err
	}
	return s.inListWrite(ctx, listID, func(q *dbgen.Queries) error {
		_, err := setListItemNote(ctx, q, owner, listID, itemID, strings.TrimSpace(note))
		return err
	})
}

func setListItemNote(ctx context.Context, q *dbgen.Queries, owner, listID, itemID pgtype.UUID, note string) (dbgen.TrickListItem, error) {
	item, err := q.GetTrickListItemByID(ctx, dbgen.GetTrickListItemByIDParams{TrickListID: listID, ID: itemID})
	if errors.Is(err, pgx.ErrNoRows) {
		return dbgen.TrickListItem{}, ErrNotFound
	}
	if err != nil {
		return dbgen.TrickListItem{}, fmt.Errorf("list: get item: %w", err)
	}
	if item.Kind == dbgen.ListItemKindNote && note == "" {
		return dbgen.TrickListItem{}, ErrInvalidListItem
	}
	row, err := q.SetTrickListItemNote(ctx, dbgen.SetTrickListItemNoteParams{
		TrickListID: listID, ID: itemID, Note: pgtype.Text{String: note, Valid: note != ""},
		UpdatedAt: requiredTimestamptz(time.Now()), UpdatedBy: owner,
	})
	if err != nil {
		return dbgen.TrickListItem{}, fmt.Errorf("list: set note: %w", err)
	}
	return row, nil
}

// appendListItem puts a trick at the end of a list as a new item with id,
// or returns its item where it is when it is on the list already. Takes
// a Queries so it can run inside a transaction (a goal batch, say).
func appendListItem(ctx context.Context, q *dbgen.Queries, owner, listID, id, trickID pgtype.UUID, now pgtype.Timestamptz) (dbgen.TrickListItem, error) {
	item, err := q.GetTrickListItem(ctx, dbgen.GetTrickListItemParams{TrickListID: listID, TrickID: trickID})
	if err == nil {
		return item, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return dbgen.TrickListItem{}, fmt.Errorf("list: get item: %w", err)
	}
	position, err := nextListPosition(ctx, q, listID)
	if err != nil {
		return dbgen.TrickListItem{}, err
	}
	item, err = q.AddTrickListItem(ctx, dbgen.AddTrickListItemParams{
		ID:          id,
		TrickListID: listID,
		TrickID:     trickID,
		Position:    position,
		CreatedAt:   now,
		CreatedBy:   owner,
	})
	if err != nil {
		return dbgen.TrickListItem{}, dbError("list: add item", err)
	}
	return item, nil
}

// nextListPosition is the position after a list's last item.
func nextListPosition(ctx context.Context, q *dbgen.Queries, listID pgtype.UUID) (string, error) {
	last, err := q.LastTrickListPosition(ctx, listID)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return fracindex.First(), nil
	case err != nil:
		return "", fmt.Errorf("list: last position: %w", err)
	}
	position, err := fracindex.After(last)
	if err != nil {
		return "", fmt.Errorf("list: next position: %w", err)
	}
	return position, nil
}

// AddGoal puts one of owner's goals on one of their lists, and its trick
// on the list if it isn't there yet: a goal belongs to a list item, so
// the item has to exist. A goal already on another list moves.
func (s *ListService) AddGoal(ctx context.Context, owner, listID, goalID pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, listID); err != nil {
		return err
	}
	goal, err := s.goals.getOwned(ctx, owner, goalID)
	if err != nil {
		return err
	}
	return s.inListWrite(ctx, listID, func(q *dbgen.Queries) error {
		now := requiredTimestamptz(time.Now())
		if _, err := appendListItem(ctx, q, owner, listID, newV7(), goal.TrickID, now); err != nil {
			return err
		}
		if _, err := q.SetGoalTrickList(ctx, dbgen.SetGoalTrickListParams{
			ID: goalID, TrickListID: listID, UpdatedAt: now, UpdatedBy: owner,
		}); err != nil {
			return fmt.Errorf("list: add goal: %w", err)
		}
		return nil
	})
}

// RemoveGoal takes a goal off a list; the goal stays on its trick, and
// the trick stays on the list. A goal that isn't on the list is a no-op.
func (s *ListService) RemoveGoal(ctx context.Context, owner, listID, goalID pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, listID); err != nil {
		return err
	}
	goal, err := s.goals.getOwned(ctx, owner, goalID)
	if err != nil {
		return err
	}
	if goal.TrickListID != listID {
		return nil
	}
	if _, err := s.q.SetGoalTrickList(ctx, dbgen.SetGoalTrickListParams{
		ID: goalID, UpdatedAt: requiredTimestamptz(time.Now()), UpdatedBy: owner,
	}); err != nil {
		return fmt.Errorf("list: remove goal: %w", err)
	}
	return nil
}

// AddSiteswaps appends patterns to a list owner owns, in the given order,
// as owner's tricks for them (see TrickService.ForSiteswap): an existing
// trick for the pattern is reused, otherwise a siteswap-only one is
// created. Patterns already on the list, and repeats, are skipped. All or
// nothing: an invalid notation fails the whole batch. Returns how many
// tricks were added, and the named tricks that stood in for a pattern,
// so the caller can tell the user a pattern went in under another name.
func (s *ListService) AddSiteswaps(ctx context.Context, owner, listID pgtype.UUID, notations []string) (int, []ReusedTrick, error) {
	if _, err := s.getOwned(ctx, owner, listID); err != nil {
		return 0, nil, err
	}
	var added int
	var reused []ReusedTrick
	err := s.inPatternWrite(ctx, owner, listID, func(q *dbgen.Queries) (err error) {
		added, reused, err = appendSiteswaps(ctx, q, owner, listID, notations)
		return err
	})
	if err != nil {
		return 0, nil, err
	}
	return added, reused, nil
}

// CreateWithSiteswaps creates a list owned by owner, as Create does, and
// appends patterns to it, as AddSiteswaps does, in one transaction: when
// a pattern fails, no list is left behind.
func (s *ListService) CreateWithSiteswaps(
	ctx context.Context, owner, id pgtype.UUID, f ListFields, notations []string,
) (int, []ReusedTrick, error) {
	if err := s.checkFields(ctx, owner, f); err != nil {
		return 0, nil, err
	}
	var added int
	var reused []ReusedTrick
	err := inAccountTx(ctx, s.db, s.q, owner, func(q *dbgen.Queries, _ pgx.Tx) (err error) {
		if _, err := createList(ctx, q, owner, id, f); err != nil {
			return err
		}
		added, reused, err = appendSiteswaps(ctx, q, owner, id, notations)
		return err
	})
	if err != nil {
		return 0, nil, err
	}
	return added, reused, nil
}

// appendSiteswaps does the work of AddSiteswaps with q, inside its
// caller's transaction: appendPatterns with no names, where an invalid
// notation fails the batch before anything is written.
func appendSiteswaps(ctx context.Context, q *dbgen.Queries, owner, listID pgtype.UUID, notations []string) (int, []ReusedTrick, error) {
	lines := make([]PatternLine, len(notations))
	for i, n := range notations {
		lines[i] = PatternLine{Notation: n}
	}
	results, err := planPatterns(ctx, q, owner, listID, lines, false)
	if err != nil {
		return 0, nil, err
	}
	for _, r := range results {
		if r.Err != nil {
			return 0, nil, r.Err
		}
	}
	if err := applyPatterns(ctx, q, owner, listID, results); err != nil {
		return 0, nil, err
	}
	added, reused := AddedAndReused(results)
	return added, reused, nil
}

// AddedAndReused counts the results that put a trick on the list, and
// picks out those that went in as a named trick under a name other than
// the line's notation, so the caller can tell the user.
func AddedAndReused(results []PatternResult) (int, []ReusedTrick) {
	added := 0
	var reused []ReusedTrick
	for _, r := range results {
		if !r.Outcome.adds() {
			continue
		}
		added++
		if r.Outcome == PatternReused && r.Trick.Name.Valid && r.Trick.Name.String != r.Line.Notation {
			reused = append(reused, ReusedTrick{Siteswap: r.Line.Notation, Trick: r.Trick})
		}
	}
	return added, reused
}

// ReusedTrick is an existing named trick a pattern was saved as.
type ReusedTrick struct {
	Siteswap string
	Trick    dbgen.Trick
}

// RemoveTrick takes a trick off a list owner owns, whatever its item.
func (s *ListService) RemoveTrick(ctx context.Context, owner, listID, trickID pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, listID); err != nil {
		return err
	}
	return s.inListWrite(ctx, listID, func(q *dbgen.Queries) error {
		if item, err := q.GetTrickListItem(ctx, dbgen.GetTrickListItemParams{TrickListID: listID, TrickID: trickID}); err == nil {
			if err := dropItemEdges(ctx, q, owner, listID, item.ID); err != nil {
				return err
			}
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("list: remove trick: %w", err)
		}
		if err := q.RemoveTrickFromList(ctx, dbgen.RemoveTrickFromListParams{
			TrickListID: listID,
			TrickID:     trickID,
			DeletedAt:   requiredTimestamptz(time.Now()),
			DeletedBy:   owner,
		}); err != nil {
			return fmt.Errorf("list: remove trick: %w", err)
		}
		return nil
	})
}

// RemoveItem takes an item, a trick or a note, off a list owner owns.
func (s *ListService) RemoveItem(ctx context.Context, owner, listID, itemID pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, listID); err != nil {
		return err
	}
	return s.inListWrite(ctx, listID, func(q *dbgen.Queries) error {
		if err := dropItemEdges(ctx, q, owner, listID, itemID); err != nil {
			return err
		}
		n, err := q.RemoveTrickListItem(ctx, dbgen.RemoveTrickListItemParams{
			TrickListID: listID,
			ID:          itemID,
			DeletedAt:   requiredTimestamptz(time.Now()),
			DeletedBy:   owner,
		})
		if err != nil {
			return fmt.Errorf("list: remove item: %w", err)
		}
		if n == 0 {
			return ErrNotFound
		}
		return nil
	})
}

// Move places an item between two neighbours, identified by the position
// keys the client saw: after is the item it should follow, before the item
// it should precede, nil for the start or end of the list.
//
// Neighbours rather than an index: an index computed against a stale view
// lands silently in the wrong place, whereas neighbours either still
// bracket a gap or fail loudly with ErrStaleNeighbours. Returns the item's
// new position.
func (s *ListService) Move(ctx context.Context, owner, listID, itemID pgtype.UUID, after, before *string) (string, error) {
	if _, err := s.getOwned(ctx, owner, listID); err != nil {
		return "", err
	}
	var position string
	err := s.inListWrite(ctx, listID, func(q *dbgen.Queries) error {
		rows, err := q.ListOrderedTrickListItems(ctx, listID)
		if err != nil {
			return fmt.Errorf("list: items: %w", err)
		}
		// The client knows only the visible positions. Hidden items still
		// occupy keys, so find the physical gap after validating the move.
		items := make([]dbgen.TrickListItem, 0, len(rows))
		var others, visible []string
		found := false
		for _, row := range rows {
			it := row.TrickListItem
			items = append(items, it)
			if it.ID == itemID {
				found = row.Visible
				continue
			}
			others = append(others, it.Position)
			if row.Visible {
				visible = append(visible, it.Position)
			}
		}
		if !found {
			return ErrNotFound
		}
		if !adjacent(visible, after, before) {
			return ErrStaleNeighbours
		}
		next := 0
		if after != nil {
			next = slices.Index(others, *after) + 1
		}
		var actualBefore *string
		if next < len(others) {
			actualBefore = &others[next]
		}
		position, err = fracindex.Between(after, actualBefore)
		if errors.Is(err, fracindex.ErrExhausted) {
			position, err = rebalance(ctx, q, owner, listID, items, itemID, after)
		}
		if err != nil {
			return fmt.Errorf("list: position: %w", err)
		}
		return q.SetTrickListItemPosition(ctx, dbgen.SetTrickListItemPositionParams{
			TrickListID: listID,
			ID:          itemID,
			Position:    position,
			UpdatedAt:   requiredTimestamptz(time.Now()),
			UpdatedBy:   owner,
		})
	})
	if err != nil {
		return "", err
	}
	return position, nil
}

// adjacent reports whether after and before are consecutive in order (nil
// standing for the start and end), i.e. still bracket a gap.
func adjacent(order []string, after, before *string) bool {
	start := 0
	if after != nil {
		i := slices.Index(order, *after)
		if i < 0 {
			return false
		}
		start = i + 1
	}
	if before == nil {
		return start == len(order)
	}
	return start < len(order) && order[start] == *before
}

// rebalance respaces a list's positions evenly (fracindex.Spread) when a
// move ran out of room between its neighbours, and returns the moved
// item's slot in the new spacing: right after the item whose old position
// was after. Runs inside Move's transaction.
func rebalance(
	ctx context.Context, q *dbgen.Queries, owner, listID pgtype.UUID,
	items []dbgen.TrickListItem, moved pgtype.UUID, after *string,
) (string, error) {
	// The final order: everything but the moved item, with it reinserted
	// after its new predecessor.
	var order []pgtype.UUID
	if after == nil {
		order = append(order, moved)
	}
	for _, it := range items {
		if it.ID == moved {
			continue
		}
		order = append(order, it.ID)
		if after != nil && it.Position == *after {
			order = append(order, moved)
		}
	}

	keys, err := writeOrder(ctx, q, owner, listID, order)
	if err != nil {
		return "", err
	}
	return keys[slices.Index(order, moved)], nil
}

// writeOrder gives the items of order, which must be every live item of
// the list, fresh evenly spread positions in that order, and returns them.
func writeOrder(ctx context.Context, q *dbgen.Queries, owner, listID pgtype.UUID, order []pgtype.UUID) ([]string, error) {
	now := requiredTimestamptz(time.Now())
	set := func(itemID pgtype.UUID, position string) error {
		return q.SetTrickListItemPosition(ctx, dbgen.SetTrickListItemPositionParams{
			TrickListID: listID,
			ID:          itemID,
			Position:    position,
			UpdatedAt:   now,
			UpdatedBy:   owner,
		})
	}
	// Positions are unique per list, checked row by row, so the new keys
	// can't be written over the old ones directly. Park every item on a
	// temporary key first: '~' sorts after every fracindex digit and
	// never appears in a real key.
	for i, id := range order {
		if err := set(id, fmt.Sprintf("~%08d", i)); err != nil {
			return nil, err
		}
	}
	keys := fracindex.Spread(len(order))
	for i, key := range keys {
		if err := set(order[i], key); err != nil {
			return nil, err
		}
	}
	return keys, nil
}

// SetOrder puts the items of a list owner owns in the given order. The
// expected IDs must match the visible list's current order, and itemIDs
// must be a permutation of it. Items of deleted tricks go last.
func (s *ListService) SetOrder(ctx context.Context, owner, listID pgtype.UUID, expectedIDs, itemIDs []pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, listID); err != nil {
		return err
	}
	return s.inListWrite(ctx, listID, func(q *dbgen.Queries) error {
		rows, err := q.ListOrderedTrickListItems(ctx, listID)
		if err != nil {
			return fmt.Errorf("list: items: %w", err)
		}
		shown := make(map[pgtype.UUID]bool, len(rows))
		current := make([]pgtype.UUID, 0, len(rows))
		var hidden []pgtype.UUID
		for _, row := range rows {
			id := row.TrickListItem.ID
			if row.Visible {
				current = append(current, id)
				shown[id] = true
			} else {
				hidden = append(hidden, id)
			}
		}
		if !slices.Equal(expectedIDs, current) || len(itemIDs) != len(current) {
			return ErrStaleNeighbours
		}
		for _, id := range itemIDs {
			if !shown[id] {
				return ErrStaleNeighbours
			}
			delete(shown, id)
		}
		_, err = writeOrder(ctx, q, owner, listID, append(slices.Clone(itemIDs), hidden...))
		return err
	})
}

// inListWrite holds the list lock from before reading its order until the
// change to its membership or positions commits.
func (s *ListService) inListWrite(ctx context.Context, listID pgtype.UUID, write func(*dbgen.Queries) error) error {
	return inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		return withLockedList(ctx, q, listID, write)
	})
}

// Pasting can create personal tricks. Check account limits and update the
// list's order in the same transaction, taking the account lock first.
func (s *ListService) inPatternWrite(ctx context.Context, owner, listID pgtype.UUID, write func(*dbgen.Queries) error) error {
	return inAccountTx(ctx, s.db, s.q, owner, func(q *dbgen.Queries, _ pgx.Tx) error {
		return withLockedList(ctx, q, listID, write)
	})
}

func withLockedList(ctx context.Context, q *dbgen.Queries, listID pgtype.UUID, write func(*dbgen.Queries) error) error {
	if _, err := q.LockTrickList(ctx, listID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		return fmt.Errorf("list: lock: %w", err)
	}
	return write(q)
}

// readable returns a list user may read, without the goals GetReadable
// attaches: the ownership and membership operations only need the row.
func (s *ListService) readable(ctx context.Context, user, id pgtype.UUID) (dbgen.TrickList, error) {
	list, err := s.q.GetTrickList(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return dbgen.TrickList{}, ErrNotFound
		}
		return dbgen.TrickList{}, fmt.Errorf("list: get: %w", err)
	}
	if list.UserID != user && list.Visibility == dbgen.ListVisibilityPrivate {
		return dbgen.TrickList{}, ErrNotFound
	}
	return list, nil
}

func (s *ListService) getOwned(ctx context.Context, owner, id pgtype.UUID) (dbgen.TrickList, error) {
	list, err := s.readable(ctx, owner, id)
	if err != nil {
		return dbgen.TrickList{}, err
	}
	if list.UserID != owner {
		return dbgen.TrickList{}, ErrForbidden
	}
	return list, nil
}

// nonEmptyText is optionalText that also treats a blank string as NULL,
// for optional free-text fields where "" means "clear it".
func nonEmptyText(s *string) pgtype.Text {
	if s == nil || strings.TrimSpace(*s) == "" {
		return pgtype.Text{}
	}
	return pgtype.Text{String: strings.TrimSpace(*s), Valid: true}
}
