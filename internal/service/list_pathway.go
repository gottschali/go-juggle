package service

import (
	"context"
	"errors"
	"fmt"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// ErrEdgeCycle is returned for an edge that would make a list's items
// depend on themselves: the learning path has to stay a DAG.
var ErrEdgeCycle = errors.New("an item can't come after itself, directly or through the items between")

// ErrEdgeSelf is returned for an edge from an item to itself.
var ErrEdgeSelf = errors.New("an item can't come after itself")

// ListEdge says that item To comes after item From on a pathway list.
type ListEdge struct {
	From, To pgtype.UUID
}

// Pathway is what a list says about the order of its items beyond their
// positions, with the viewer's own progress on them.
type Pathway struct {
	// Edges are the list owner's, between live items.
	Edges []ListEdge
	// Ticked are the items the viewer ticked "I can do this".
	Ticked []pgtype.UUID
	// Suggestions are edges the tricks' prerequisite references imply and
	// the list does not have yet. Only the owner is shown them.
	Suggestions []ListEdge
}

// Pathway returns a list's edges, the viewer's ticks, and, for the owner,
// the edges the tricks' prerequisites suggest.
func (s *ListService) Pathway(ctx context.Context, user, listID pgtype.UUID) (Pathway, error) {
	list, err := s.readable(ctx, user, listID)
	if err != nil {
		return Pathway{}, err
	}
	edges, err := listEdges(ctx, s.q, listID)
	if err != nil {
		return Pathway{}, err
	}
	p := Pathway{Edges: edges, Ticked: []pgtype.UUID{}, Suggestions: []ListEdge{}}
	if user.Valid {
		ticked, err := s.q.ListTickedItems(ctx, dbgen.ListTickedItemsParams{UserID: user, TrickListID: listID})
		if err != nil {
			return Pathway{}, fmt.Errorf("list: ticks: %w", err)
		}
		p.Ticked = append(p.Ticked, ticked...)
	}
	if list.UserID == user {
		rows, err := s.q.ListPrerequisiteSuggestions(ctx, listID)
		if err != nil {
			return Pathway{}, fmt.Errorf("list: suggestions: %w", err)
		}
		// What the existing edges already imply isn't a suggestion either:
		// a -> b -> c makes a -> c redundant.
		for _, r := range rows {
			if r.FromItemID != r.ToItemID && !reaches(edges, r.FromItemID, r.ToItemID) {
				p.Suggestions = append(p.Suggestions, ListEdge{From: r.FromItemID, To: r.ToItemID})
			}
		}
	}
	return p, nil
}

// listEdges is a list's path as its viewers see it: the stored edges
// between live items, with the hidden ones (items whose trick was deleted,
// which can't come back) taken out the way removing an item takes it out,
// so a deleted trick doesn't cut the path in two.
func listEdges(ctx context.Context, q *dbgen.Queries, listID pgtype.UUID) ([]ListEdge, error) {
	stored, err := storedEdges(ctx, q, listID)
	if err != nil {
		return nil, err
	}
	hidden, err := hiddenItems(ctx, q, listID)
	if err != nil {
		return nil, err
	}
	return contract(stored, hidden), nil
}

// storedEdges is a list's edges between live items, as stored.
func storedEdges(ctx context.Context, q *dbgen.Queries, listID pgtype.UUID) ([]ListEdge, error) {
	rows, err := q.ListTrickListEdges(ctx, listID)
	if err != nil {
		return nil, fmt.Errorf("list: edges: %w", err)
	}
	edges := make([]ListEdge, len(rows))
	for i, r := range rows {
		edges[i] = ListEdge{From: r.FromItemID, To: r.ToItemID}
	}
	return edges, nil
}

// hiddenItems is a list's live items that nobody sees: their trick was deleted.
func hiddenItems(ctx context.Context, q *dbgen.Queries, listID pgtype.UUID) (map[pgtype.UUID]bool, error) {
	rows, err := q.ListOrderedTrickListItems(ctx, listID)
	if err != nil {
		return nil, fmt.Errorf("list: items: %w", err)
	}
	hidden := map[pgtype.UUID]bool{}
	for _, row := range rows {
		if !row.Visible {
			hidden[row.TrickListItem.ID] = true
		}
	}
	return hidden, nil
}

// contract takes items out of a path, one at a time in the order the edges
// name them, joining what came before each to what came after it. A join
// the rest of the path already implies is left out (a -> b -> d with
// a -> c -> d needs no a -> d once b goes), so only what the item carried
// is kept. A join can't close a cycle: the item already ran from each
// predecessor to each successor.
func contract(edges []ListEdge, gone map[pgtype.UUID]bool) []ListEdge {
	if len(gone) == 0 {
		return edges
	}
	var order []pgtype.UUID
	seen := map[pgtype.UUID]bool{}
	for _, e := range edges {
		for _, id := range []pgtype.UUID{e.From, e.To} {
			if gone[id] && !seen[id] {
				seen[id] = true
				order = append(order, id)
			}
		}
	}
	for _, id := range order {
		var before, after []pgtype.UUID
		rest := make([]ListEdge, 0, len(edges))
		for _, e := range edges {
			switch id {
			case e.To:
				before = append(before, e.From)
			case e.From:
				after = append(after, e.To)
			default:
				rest = append(rest, e)
			}
		}
		for _, from := range before {
			for _, to := range after {
				if !reaches(rest, from, to) {
					rest = append(rest, ListEdge{From: from, To: to})
				}
			}
		}
		edges = rest
	}
	return edges
}

// settleHiddenEdges writes down what listEdges reads: the hidden items'
// edges become the joins between their neighbours, so the owner can take a
// join away like any other edge.
func settleHiddenEdges(ctx context.Context, q *dbgen.Queries, owner, listID pgtype.UUID) error {
	hidden, err := hiddenItems(ctx, q, listID)
	if err != nil || len(hidden) == 0 {
		return err
	}
	stored, err := storedEdges(ctx, q, listID)
	if err != nil {
		return err
	}
	for id := range hidden {
		if err := q.RemoveTrickListEdgesOfItem(ctx, dbgen.RemoveTrickListEdgesOfItemParams{TrickListID: listID, FromItemID: id}); err != nil {
			return fmt.Errorf("list: drop hidden edges: %w", err)
		}
	}
	for _, e := range contract(stored, hidden) {
		if err := addEdge(ctx, q, owner, listID, e.From, e.To); err != nil {
			return err
		}
	}
	return nil
}

// reaches reports whether following edges from start leads to target.
func reaches(edges []ListEdge, start, target pgtype.UUID) bool {
	next := map[pgtype.UUID][]pgtype.UUID{}
	for _, e := range edges {
		next[e.From] = append(next[e.From], e.To)
	}
	seen := map[pgtype.UUID]bool{start: true}
	stack := []pgtype.UUID{start}
	for len(stack) > 0 {
		cur := stack[len(stack)-1]
		stack = stack[:len(stack)-1]
		if cur == target {
			return true
		}
		for _, n := range next[cur] {
			if !seen[n] {
				seen[n] = true
				stack = append(stack, n)
			}
		}
	}
	return false
}

// AddEdge makes item to come after item from on a list owner owns. Adding
// an edge the list has is a no-op; one that would close a cycle is
// ErrEdgeCycle.
func (s *ListService) AddEdge(ctx context.Context, owner, listID, from, to pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, listID); err != nil {
		return err
	}
	if from == to {
		return ErrEdgeSelf
	}
	return s.inListWrite(ctx, listID, func(q *dbgen.Queries) error {
		for _, id := range []pgtype.UUID{from, to} {
			if _, err := q.GetTrickListItemByID(ctx, dbgen.GetTrickListItemByIDParams{TrickListID: listID, ID: id}); err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return ErrNotFound
				}
				return fmt.Errorf("list: edge item: %w", err)
			}
		}
		edges, err := listEdges(ctx, q, listID)
		if err != nil {
			return err
		}
		if reaches(edges, to, from) {
			return ErrEdgeCycle
		}
		return addEdge(ctx, q, owner, listID, from, to)
	})
}

func addEdge(ctx context.Context, q *dbgen.Queries, owner, listID, from, to pgtype.UUID) error {
	if err := q.AddTrickListEdge(ctx, dbgen.AddTrickListEdgeParams{
		TrickListID: listID, FromItemID: from, ToItemID: to,
		CreatedAt: requiredTimestamptz(time.Now()), CreatedBy: owner,
	}); err != nil {
		return fmt.Errorf("list: add edge: %w", err)
	}
	return nil
}

// RemoveEdge takes an edge off a list owner owns.
func (s *ListService) RemoveEdge(ctx context.Context, owner, listID, from, to pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, listID); err != nil {
		return err
	}
	return s.inListWrite(ctx, listID, func(q *dbgen.Queries) error {
		// The edge may be a join around a hidden item, which is only read so far.
		if err := settleHiddenEdges(ctx, q, owner, listID); err != nil {
			return err
		}
		n, err := q.RemoveTrickListEdge(ctx, dbgen.RemoveTrickListEdgeParams{TrickListID: listID, FromItemID: from, ToItemID: to})
		if err != nil {
			return fmt.Errorf("list: remove edge: %w", err)
		}
		if n == 0 {
			return ErrNotFound
		}
		return nil
	})
}

// SetMode switches a list owner owns between a plain sequence and a
// pathway. Going to a pathway for the first time turns the list's order
// into a chain of edges, so nothing about the learning order is lost;
// going back keeps the edges, and so does going forward again.
func (s *ListService) SetMode(ctx context.Context, owner, listID pgtype.UUID, mode dbgen.ListMode) (dbgen.TrickList, error) {
	if _, err := s.getOwned(ctx, owner, listID); err != nil {
		return dbgen.TrickList{}, err
	}
	var list dbgen.TrickList
	err := s.inListWrite(ctx, listID, func(q *dbgen.Queries) error {
		if mode == dbgen.ListModePathway {
			edges, err := listEdges(ctx, q, listID)
			if err != nil {
				return err
			}
			if len(edges) == 0 {
				rows, err := q.ListOrderedTrickListItems(ctx, listID)
				if err != nil {
					return fmt.Errorf("list: items: %w", err)
				}
				var prev pgtype.UUID
				for _, row := range rows {
					if !row.Visible {
						continue
					}
					if prev.Valid {
						if err := addEdge(ctx, q, owner, listID, prev, row.TrickListItem.ID); err != nil {
							return err
						}
					}
					prev = row.TrickListItem.ID
				}
			}
		}
		var err error
		list, err = q.SetTrickListMode(ctx, dbgen.SetTrickListModeParams{
			ID: listID, Mode: mode, UpdatedAt: requiredTimestamptz(time.Now()), UpdatedBy: owner,
		})
		if err != nil {
			return fmt.Errorf("list: set mode: %w", err)
		}
		return nil
	})
	return list, err
}

// Tick records that user can do an item of a list they can read, or, with
// ticked false, takes that back.
func (s *ListService) Tick(ctx context.Context, user, listID, itemID pgtype.UUID, ticked bool) error {
	if _, err := s.readable(ctx, user, listID); err != nil {
		return err
	}
	return s.inListWrite(ctx, listID, func(q *dbgen.Queries) error {
		if _, err := q.GetTrickListItemByID(ctx, dbgen.GetTrickListItemByIDParams{TrickListID: listID, ID: itemID}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			return fmt.Errorf("list: tick item: %w", err)
		}
		if !ticked {
			if err := q.UntickListItem(ctx, dbgen.UntickListItemParams{UserID: user, ItemID: itemID}); err != nil {
				return fmt.Errorf("list: untick: %w", err)
			}
			return nil
		}
		if err := q.TickListItem(ctx, dbgen.TickListItemParams{
			UserID: user, ItemID: itemID, TickedAt: requiredTimestamptz(time.Now()),
		}); err != nil {
			return fmt.Errorf("list: tick: %w", err)
		}
		return nil
	})
}

// dropItemEdges takes an item's edges away as it leaves a list, joining
// what came before it to what came after (see contract), so removing a
// step from the middle of a path doesn't cut the path in two.
func dropItemEdges(ctx context.Context, q *dbgen.Queries, owner, listID, itemID pgtype.UUID) error {
	edges, err := listEdges(ctx, q, listID)
	if err != nil {
		return err
	}
	if err := q.RemoveTrickListEdgesOfItem(ctx, dbgen.RemoveTrickListEdgesOfItemParams{TrickListID: listID, FromItemID: itemID}); err != nil {
		return fmt.Errorf("list: drop edges: %w", err)
	}
	for _, e := range contract(edges, map[pgtype.UUID]bool{itemID: true}) {
		// Edges the list already has are no-ops (AddTrickListEdge's ON CONFLICT).
		if err := addEdge(ctx, q, owner, listID, e.From, e.To); err != nil {
			return err
		}
	}
	return nil
}

// copyEdges puts the edges of a forked list on its copy, translating item
// ids through ids (source item to its copy).
func copyEdges(ctx context.Context, q *dbgen.Queries, owner, srcID, newID pgtype.UUID, ids map[pgtype.UUID]pgtype.UUID) error {
	edges, err := listEdges(ctx, q, srcID)
	if err != nil {
		return err
	}
	for _, e := range edges {
		from, to := ids[e.From], ids[e.To]
		if !from.Valid || !to.Valid {
			continue
		}
		if err := addEdge(ctx, q, owner, newID, from, to); err != nil {
			return err
		}
	}
	return nil
}
