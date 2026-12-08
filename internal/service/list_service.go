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
// the order it was given is not of the list's items: someone else
// reordered or edited it since. The client should refetch and retry.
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
	// Goals are the goals on the list's items, with their progress, in
	// the order they were set. They are the list owner's, so a list read
	// by someone else shows what its owner is aiming for. Left out of
	// other owners' lists in Library, which would need a query each: the
	// list's own page has them.
	Goals []GoalView
	// Completion summarises Goals; its Goals count is 0 for a list with
	// none, which is also how "not loaded" reads.
	Completion GoalCompletion
}

// withGoals attaches a list's goals and completion, reading the owner's
// progress on each.
func (s *ListService) withGoals(ctx context.Context, view ListView) (ListView, error) {
	goals, err := s.goals.ListByTrickList(ctx, view.ID)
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
}

// ListPatch edits a list: nil leaves a field as it is, and an empty
// Description or Icon clears it.
type ListPatch struct {
	Name        *string
	Description *string
	Icon        *string
	Visibility  *dbgen.ListVisibility
}

// ListEntry is one item of a list, in list order, with the goals set on
// it.
type ListEntry struct {
	Position string
	// CreatedAt is when the trick was put on the list.
	CreatedAt time.Time
	Trick     TrickView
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
			OwnerName: r.OwnerUsername,
		}
	}
	// The user's own lists get their goals from one query; the followed
	// and built-in ones are someone else's, and their goals wait for
	// their page.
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
			OwnerName: r.OwnerUsername,
		}
		total = r.TotalCount
	}
	if len(rows) == 0 && p.Offset > 0 {
		// Past the last page: the window count isn't available, so ask
		// for the first page's.
		_, total, err = s.Discover(ctx, user, DiscoverParams{Search: p.Search, Sort: p.Sort, Limit: 1})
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
	return s.withGoals(ctx, ListView{
		TrickList: row.TrickList, BuiltIn: row.IsBuiltIn, ItemCount: row.ItemCount, Following: row.Following,
		FollowerCount: row.FollowerCount, ForkCount: row.ForkCount, ForkedFromName: row.ForkedFromName,
		OwnerName: row.OwnerUsername,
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
// newID: its name, description, icon, and items in order. The copy holds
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
			CreatedAt:    now,
			CreatedBy:    user,
		})
		if err != nil {
			return fmt.Errorf("list: fork: %w", err)
		}
		entries, err := q.ListTrickListEntries(ctx, src.ID)
		if err != nil {
			return fmt.Errorf("list: fork: entries: %w", err)
		}
		for i, key := range fracindex.Spread(len(entries)) {
			if _, err := q.AddTrickListItem(ctx, dbgen.AddTrickListItemParams{
				TrickListID: newID,
				TrickID:     entries[i].Trick.ID,
				Position:    key,
				CreatedAt:   now,
				CreatedBy:   user,
			}); err != nil {
				return fmt.Errorf("list: fork: copy item: %w", err)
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
	updated, err := s.q.UpdateTrickList(ctx, params)
	if err != nil {
		return dbgen.TrickList{}, fmt.Errorf("list: update: %w", err)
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
	rows, err := s.q.ListTrickListEntries(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("list: entries: %w", err)
	}
	tricks := make([]dbgen.Trick, len(rows))
	for i, r := range rows {
		tricks[i] = r.Trick
	}
	views, err := s.tricks.Views(ctx, tricks)
	if err != nil {
		return nil, err
	}
	goals, err := s.goals.ListByTrickList(ctx, id)
	if err != nil {
		return nil, err
	}
	progress, err := s.goals.WithProgress(ctx, list.UserID, goals)
	if err != nil {
		return nil, err
	}
	byTrick := map[pgtype.UUID][]GoalView{}
	for _, g := range progress {
		byTrick[g.TrickID] = append(byTrick[g.TrickID], g)
	}
	entries := make([]ListEntry, len(rows))
	for i, r := range rows {
		entries[i] = ListEntry{Position: r.Position, CreatedAt: r.CreatedAt.Time, Trick: views[i], Goals: byTrick[r.Trick.ID]}
	}
	return entries, nil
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
// operation is idempotent.
func (s *ListService) AddTrick(ctx context.Context, owner, listID, trickID pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, listID); err != nil {
		return err
	}
	if _, err := s.tricks.GetReadable(ctx, owner, trickID); err != nil {
		return err
	}
	return appendListItem(ctx, s.q, owner, listID, trickID, requiredTimestamptz(time.Now()))
}

// appendListItem puts a trick at the end of a list, leaving a trick
// that's already on it where it is. Takes a Queries so it can run inside
// a transaction (a goal batch, say).
func appendListItem(ctx context.Context, q *dbgen.Queries, owner, listID, trickID pgtype.UUID, now pgtype.Timestamptz) error {
	_, err := q.GetTrickListItem(ctx, dbgen.GetTrickListItemParams{TrickListID: listID, TrickID: trickID})
	if err == nil {
		return nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("list: get item: %w", err)
	}
	position := fracindex.First()
	last, err := q.LastTrickListPosition(ctx, listID)
	switch {
	case err == nil:
		if position, err = fracindex.After(last); err != nil {
			return fmt.Errorf("list: next position: %w", err)
		}
	case !errors.Is(err, pgx.ErrNoRows):
		return fmt.Errorf("list: last position: %w", err)
	}
	if _, err := q.AddTrickListItem(ctx, dbgen.AddTrickListItemParams{
		TrickListID: listID,
		TrickID:     trickID,
		Position:    position,
		CreatedAt:   now,
		CreatedBy:   owner,
	}); err != nil {
		return fmt.Errorf("list: add item: %w", err)
	}
	return nil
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
	return inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		now := requiredTimestamptz(time.Now())
		if err := appendListItem(ctx, q, owner, listID, goal.TrickID, now); err != nil {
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
	err := inAccountTx(ctx, s.db, s.q, owner, func(q *dbgen.Queries, _ pgx.Tx) (err error) {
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
	results, err := planPatterns(ctx, q, owner, listID, lines)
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

// ReusedTrick is a named trick that a bare pattern was saved as: the
// user's trick for that siteswap, under a name of its own.
type ReusedTrick struct {
	Siteswap string
	Trick    dbgen.Trick
}

// RemoveTrick takes a trick off a list owner owns.
func (s *ListService) RemoveTrick(ctx context.Context, owner, listID, trickID pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, listID); err != nil {
		return err
	}
	if err := s.q.RemoveTrickListItem(ctx, dbgen.RemoveTrickListItemParams{
		TrickListID: listID,
		TrickID:     trickID,
		DeletedAt:   requiredTimestamptz(time.Now()),
		DeletedBy:   owner,
	}); err != nil {
		return fmt.Errorf("list: remove item: %w", err)
	}
	return nil
}

// Move places a trick between two neighbours, identified by the position
// keys the client saw: after is the item it should follow, before the item
// it should precede, nil for the start or end of the list.
//
// Neighbours rather than an index: an index computed against a stale view
// lands silently in the wrong place, whereas neighbours either still
// bracket a gap or fail loudly with ErrStaleNeighbours. Returns the item's
// new position.
func (s *ListService) Move(ctx context.Context, owner, listID, trickID pgtype.UUID, after, before *string) (string, error) {
	if _, err := s.getOwned(ctx, owner, listID); err != nil {
		return "", err
	}
	var position string
	err := inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		items, err := q.ListTrickListItems(ctx, listID)
		if err != nil {
			return fmt.Errorf("list: items: %w", err)
		}
		// The order with the moved item taken out.
		var others []string
		found := false
		for _, it := range items {
			if it.TrickID == trickID {
				found = true
				continue
			}
			others = append(others, it.Position)
		}
		if !found {
			return ErrNotFound
		}
		if !adjacent(others, after, before) {
			return ErrStaleNeighbours
		}

		position, err = fracindex.Between(after, before)
		if errors.Is(err, fracindex.ErrExhausted) {
			position, err = rebalance(ctx, q, owner, listID, items, trickID, after)
		}
		if err != nil {
			return fmt.Errorf("list: position: %w", err)
		}
		return q.SetTrickListItemPosition(ctx, dbgen.SetTrickListItemPositionParams{
			TrickListID: listID,
			TrickID:     trickID,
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
		if it.TrickID == moved {
			continue
		}
		order = append(order, it.TrickID)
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
	set := func(trickID pgtype.UUID, position string) error {
		return q.SetTrickListItemPosition(ctx, dbgen.SetTrickListItemPositionParams{
			TrickListID: listID,
			TrickID:     trickID,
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

// SetOrder puts the items of a list owner owns in the given order, as a
// sort the user chose to keep. trickIDs must name every item on the list
// once, and nothing else: one that misses an item or names a removed one
// was worked out from a list that has changed since, ErrStaleNeighbours.
func (s *ListService) SetOrder(ctx context.Context, owner, listID pgtype.UUID, trickIDs []pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, listID); err != nil {
		return err
	}
	return inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		items, err := q.ListTrickListItems(ctx, listID)
		if err != nil {
			return fmt.Errorf("list: items: %w", err)
		}
		if len(items) != len(trickIDs) {
			return ErrStaleNeighbours
		}
		onList := make(map[pgtype.UUID]bool, len(items))
		for _, it := range items {
			onList[it.TrickID] = true
		}
		for _, id := range trickIDs {
			if !onList[id] {
				return ErrStaleNeighbours
			}
			delete(onList, id) // a repeated id then counts as stale too
		}
		_, err = writeOrder(ctx, q, owner, listID, trickIDs)
		return err
	})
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
