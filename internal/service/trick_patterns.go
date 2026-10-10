package service

import (
	"context"
	"fmt"
	"slices"
	"strings"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/pkg/siteswap"
	"github.com/jackc/pgx/v5/pgtype"
)

// CanonicalNotation returns the canonical rotation of a siteswap (6631 for
// 1663 and 3166), so every rotation of a pattern files under one notation.
// Notations the library doesn't normalize (sync, multiplex) and invalid
// ones come back trimmed but otherwise as they are.
func CanonicalNotation(notation string) string {
	notation = strings.TrimSpace(notation)
	if notation == "" {
		return ""
	}
	s, err := siteswap.New(notation)
	if err != nil || s.Normalized == "" {
		return notation
	}
	return s.Normalized
}

// TrickPatternGroup is the tricks of a user that share a pattern: their
// siteswaps are rotations of Pattern.
type TrickPatternGroup struct {
	Pattern string
	Tricks  []dbgen.Trick
}

// ownedByPattern groups owner's tricks with a siteswap by the canonical
// rotation of their notation, keeping GetOwnedTrickForSiteswap's order
// (siteswap-only tricks first, then oldest) within each group.
func ownedByPattern(ctx context.Context, q *dbgen.Queries, owner pgtype.UUID) (map[string][]pgtype.UUID, []string, error) {
	rows, err := q.ListOwnedSiteswapTricks(ctx, owner)
	if err != nil {
		return nil, nil, fmt.Errorf("trick: list siteswap tricks: %w", err)
	}
	canonical := map[string]string{}
	groups := map[string][]pgtype.UUID{}
	var order []string
	for _, r := range rows {
		c, ok := canonical[r.Notation]
		if !ok {
			c = CanonicalNotation(r.Notation)
			canonical[r.Notation] = c
		}
		if _, seen := groups[c]; !seen {
			order = append(order, c)
		}
		groups[c] = append(groups[c], r.ID)
	}
	return groups, order, nil
}

// samePattern returns owner's tricks whose siteswap is a rotation of
// notation, preferred one first.
func samePattern(ctx context.Context, q *dbgen.Queries, owner pgtype.UUID, notation string) ([]dbgen.Trick, error) {
	pattern := CanonicalNotation(notation)
	if pattern == "" {
		return nil, nil
	}
	groups, _, err := ownedByPattern(ctx, q, owner)
	if err != nil {
		return nil, err
	}
	return tricksInOrder(ctx, q, groups[pattern])
}

// tricksInOrder loads tricks by id, in the order of ids.
func tricksInOrder(ctx context.Context, q *dbgen.Queries, ids []pgtype.UUID) ([]dbgen.Trick, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	tricks, err := q.ListTricksByIDs(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("trick: by ids: %w", err)
	}
	slices.SortFunc(tricks, func(a, b dbgen.Trick) int {
		return slices.Index(ids, a.ID) - slices.Index(ids, b.ID)
	})
	return tricks, nil
}

// SamePattern returns owner's tricks whose siteswap is notation or a
// rotation of it, so adding a trick can point out the ones the user
// already has.
func (s *TrickService) SamePattern(ctx context.Context, owner pgtype.UUID, notation string) ([]dbgen.Trick, error) {
	return samePattern(ctx, s.q, owner, notation)
}

// Duplicates returns every group of owner's tricks that share a pattern,
// two or more tricks each, by pattern.
func (s *TrickService) Duplicates(ctx context.Context, owner pgtype.UUID) ([]TrickPatternGroup, error) {
	groups, order, err := ownedByPattern(ctx, s.q, owner)
	if err != nil {
		return nil, err
	}
	slices.Sort(order)
	var dups []TrickPatternGroup
	for _, pattern := range order {
		if len(groups[pattern]) < 2 {
			continue
		}
		tricks, err := tricksInOrder(ctx, s.q, groups[pattern])
		if err != nil {
			return nil, err
		}
		dups = append(dups, TrickPatternGroup{Pattern: pattern, Tricks: tricks})
	}
	return dups, nil
}
