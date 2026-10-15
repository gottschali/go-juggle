package service

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

// Laying a plan out as a session is actually practised: warm up on the
// easy things, and learn a trick after the one it is built on. Two rules,
// in order:
//
//   - A prerequisite comes before the trick that needs it. The relation
//     is the one a trick's page records (a `prerequisite` reference
//     pointing from the trick to what it needs), restricted to the tricks
//     in this plan: a prerequisite the plan does not name says nothing
//     about the order of the ones it does.
//   - Otherwise the fewest props first, then by name, so the three-ball
//     warmup comes before the five-ball work and the order is the same
//     every time.
//
// Notes keep their places. They are the plan's structure ("stretch",
// "film a run"), not something to sort around the tricks.

// trickOrderKey is how two tricks with no prerequisite between them are
// compared: props first (a trick with no prop count sorts last, since
// nothing says it is a warmup), then name, then id so the order is total.
type trickOrderKey struct {
	props int32
	name  string
	id    pgtype.UUID
}

func compareTrickOrder(a, b trickOrderKey) int {
	if a.props != b.props {
		return int(a.props - b.props)
	}
	if c := strings.Compare(a.name, b.name); c != 0 {
		return c
	}
	return strings.Compare(string(a.id.Bytes[:]), string(b.id.Bytes[:]))
}

// propsOrLast is a trick's prop count for sorting: its own if it has one,
// else the pattern's, else a number past every real prop count.
func propsOrLast(v TrickView) int32 {
	if v.NumProps.Valid {
		return int32(v.NumProps.Int16)
	}
	if v.SiteswapProps > 0 {
		return v.SiteswapProps
	}
	return 1 << 20
}

// warmupOrder sorts tricks so that a prerequisite comes before the trick
// that needs it and everything else goes fewest props first. Prerequisite
// cycles (A needs B needs A, which the data allows) cannot be honoured;
// whatever is left when no trick is free of prerequisites is appended in
// key order, so a cycle costs the rule but never an entry.
func warmupOrder(views map[pgtype.UUID]TrickView, edges []dbgen.ListReferencesTouchingRow) []pgtype.UUID {
	keys := make(map[pgtype.UUID]trickOrderKey, len(views))
	for id, v := range views {
		keys[id] = trickOrderKey{props: propsOrLast(v), name: strings.ToLower(v.Name.String), id: id}
	}
	// needs[t] are the prerequisites of t that this plan also names;
	// unlocks[p] are the tricks waiting on p.
	needs := make(map[pgtype.UUID]map[pgtype.UUID]bool, len(views))
	unlocks := make(map[pgtype.UUID][]pgtype.UUID, len(views))
	for _, e := range edges {
		if e.Kind != dbgen.RefKindPrerequisite {
			continue
		}
		// from needs to: see the "Prerequisites" group on a trick's page.
		needed, needy := e.ToTrickID, e.FromTrickID
		if _, ok := views[needed]; !ok {
			continue
		}
		if _, ok := views[needy]; !ok {
			continue
		}
		if needed == needy {
			continue
		}
		if needs[needy] == nil {
			needs[needy] = map[pgtype.UUID]bool{}
		}
		if needs[needy][needed] {
			continue
		}
		needs[needy][needed] = true
		unlocks[needed] = append(unlocks[needed], needy)
	}

	ready := make([]pgtype.UUID, 0, len(views))
	for id := range views {
		if len(needs[id]) == 0 {
			ready = append(ready, id)
		}
	}
	byKey := func(a, b pgtype.UUID) int { return compareTrickOrder(keys[a], keys[b]) }
	slices.SortFunc(ready, byKey)

	order := make([]pgtype.UUID, 0, len(views))
	placed := make(map[pgtype.UUID]bool, len(views))
	for len(ready) > 0 {
		next := ready[0]
		ready = ready[1:]
		order = append(order, next)
		placed[next] = true
		freed := false
		for _, waiting := range unlocks[next] {
			delete(needs[waiting], next)
			if len(needs[waiting]) == 0 && !placed[waiting] {
				ready = append(ready, waiting)
				freed = true
			}
		}
		if freed {
			slices.SortFunc(ready, byKey)
		}
	}
	// A cycle, if there is one.
	if len(order) < len(views) {
		rest := make([]pgtype.UUID, 0, len(views)-len(order))
		for id := range views {
			if !placed[id] {
				rest = append(rest, id)
			}
		}
		slices.SortFunc(rest, byKey)
		order = append(order, rest...)
	}
	return order
}

// SortEntries lays a plan out as a warmup: a prerequisite before the
// trick that needs it, and otherwise the fewest props first. Only the
// entries that name a trick move, and they move among the places those
// entries already hold, so notes stay where the user put them. Returns
// the plan's entries in their new order.
func (s *PlanService) SortEntries(ctx context.Context, owner, sessionID pgtype.UUID) ([]dbgen.PlanItem, error) {
	if _, err := ownedSession(ctx, s.q, owner, sessionID); err != nil {
		return nil, err
	}
	items, err := s.q.ListPlanItems(ctx, sessionID)
	if err != nil {
		return nil, fmt.Errorf("plan: entries: %w", err)
	}
	var withTrick []dbgen.PlanItem
	var ids []pgtype.UUID
	seen := map[pgtype.UUID]bool{}
	for _, it := range items {
		if !it.TrickID.Valid {
			continue
		}
		withTrick = append(withTrick, it)
		if !seen[it.TrickID] {
			seen[it.TrickID] = true
			ids = append(ids, it.TrickID)
		}
	}
	if len(withTrick) < 2 {
		return items, nil
	}

	views, err := s.tricks.ViewsByID(ctx, ids)
	if err != nil {
		return nil, err
	}
	edges, err := s.q.ListReferencesTouching(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("plan: references: %w", err)
	}
	rank := make(map[pgtype.UUID]int, len(ids))
	for i, id := range warmupOrder(views, edges) {
		rank[id] = i
	}

	// The entries this sort may move, in the order they are to end up in.
	// A trick named twice keeps its two entries together, in the order
	// they were in.
	sorted := slices.Clone(withTrick)
	slices.SortStableFunc(sorted, func(a, b dbgen.PlanItem) int { return rank[a.TrickID] - rank[b.TrickID] })

	now := requiredTimestamptz(time.Now())
	err = inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		move := func(id pgtype.UUID, position string) error {
			if _, err := q.MovePlanItem(ctx, dbgen.MovePlanItemParams{
				ID: id, Position: position, UpdatedAt: now, UpdatedBy: owner,
			}); err != nil {
				return fmt.Errorf("plan: sort entry: %w", err)
			}
			return nil
		}
		// Positions are unique per plan and checked row by row, so the
		// entries swap through temporary keys: '~' sorts after every
		// fracindex digit and never appears in a real one, the same park
		// respread (order.go) uses.
		for i, it := range withTrick {
			if err := move(it.ID, fmt.Sprintf("~%08d", i)); err != nil {
				return err
			}
		}
		// The places those entries held, reused in the new order, so the
		// notes between them stay where they are.
		for i, it := range sorted {
			if err := move(it.ID, withTrick[i].Position); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	ordered, err := s.q.ListPlanItems(ctx, sessionID)
	if err != nil {
		return nil, fmt.Errorf("plan: entries after sorting: %w", err)
	}
	return ordered, nil
}
