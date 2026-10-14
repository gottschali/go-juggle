package service

import (
	"errors"
	"fmt"

	"github.com/gottschali/go-juggle/internal/fracindex"
	"github.com/jackc/pgx/v5/pgtype"
)

// errUnknownNeighbour is returned when a move names a neighbour that is
// not in the collection being reordered, or the moved entry itself.
// Callers wrap it in their own invalid-input error.
var errUnknownNeighbour = errors.New("neighbour is not in this collection")

// orderedEntry is one row of a fractionally indexed collection: an id
// and where it currently sits.
type orderedEntry struct {
	ID       pgtype.UUID
	Position string
}

// movedPosition is the fracindex key an entry takes when it is dropped
// between two others, named by their ids; either may be nil for the
// start or the end. When fractional indexing runs out of room between
// the neighbours, the whole collection is respread first, through
// reposition, and the key the entry takes in the new spacing is
// returned. The caller writes the moved entry's own position.
//
// Shared by plan entries and practice-template entries, which order the
// same way and differ only in the table they write to.
func movedPosition(
	entries []orderedEntry, moved pgtype.UUID, after, before *pgtype.UUID,
	reposition func(id pgtype.UUID, position string) error,
) (string, error) {
	positions := make(map[pgtype.UUID]string, len(entries))
	for _, e := range entries {
		positions[e.ID] = e.Position
	}
	neighbour := func(id *pgtype.UUID) (*string, error) {
		if id == nil {
			return nil, nil
		}
		p, ok := positions[*id]
		if !ok || *id == moved {
			return nil, errUnknownNeighbour
		}
		return &p, nil
	}
	afterPos, err := neighbour(after)
	if err != nil {
		return "", err
	}
	beforePos, err := neighbour(before)
	if err != nil {
		return "", err
	}
	position, err := fracindex.Between(afterPos, beforePos)
	if errors.Is(err, fracindex.ErrExhausted) {
		return respread(entries, moved, afterPos, reposition)
	}
	if err != nil {
		return "", err
	}
	return position, nil
}

// respread restores room between positions when fractional indexing has
// run out of it, and returns the key the moved entry should take: the
// slot right after the entry it was dropped behind.
func respread(
	entries []orderedEntry, moved pgtype.UUID, afterPos *string,
	reposition func(id pgtype.UUID, position string) error,
) (string, error) {
	order := make([]orderedEntry, 0, len(entries))
	for _, e := range entries {
		if e.ID != moved {
			order = append(order, e)
		}
	}
	keys := fracindex.Spread(len(order) + 1)
	slot := 0
	if afterPos != nil {
		for i, e := range order {
			if e.Position <= *afterPos {
				slot = i + 1
			}
		}
	}
	// Positions are unique per collection and checked row by row, so a
	// new key cannot be written over an old one that is still in the
	// table. Park every row on a temporary key first: '~' sorts after
	// every fracindex digit and never appears in a real key. The moved
	// row is parked too -- its old key is as much in the way as any
	// other -- and the caller writes its final position straight after.
	for i, e := range entries {
		if err := reposition(e.ID, fmt.Sprintf("~%08d", i)); err != nil {
			return "", err
		}
	}
	k := 0
	for i, e := range order {
		if i == slot {
			k++
		}
		if err := reposition(e.ID, keys[k]); err != nil {
			return "", err
		}
		k++
	}
	return keys[slot], nil
}
