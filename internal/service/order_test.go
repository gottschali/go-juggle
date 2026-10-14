package service

import (
	"fmt"
	"strings"
	"testing"

	"github.com/gottschali/go-juggle/internal/fracindex"
	"github.com/jackc/pgx/v5/pgtype"
)

// orderTable is the rows movedPosition reorders, standing in for the
// unique (collection, position) index the real tables carry: a write
// that lands on a position another row still holds is rejected, the way
// Postgres rejects it row by row.
type orderTable struct {
	ids       []pgtype.UUID
	positions map[pgtype.UUID]string
}

func newOrderTable(n int) *orderTable {
	t := &orderTable{positions: map[pgtype.UUID]string{}}
	for i, key := range fracindex.Spread(n) {
		id := pgtype.UUID{Valid: true}
		id.Bytes[15] = byte(i + 1)
		t.ids = append(t.ids, id)
		t.positions[id] = key
	}
	return t
}

func (t *orderTable) entries() []orderedEntry {
	entries := make([]orderedEntry, 0, len(t.ids))
	for _, id := range t.ids {
		entries = append(entries, orderedEntry{ID: id, Position: t.positions[id]})
	}
	return entries
}

func (t *orderTable) reposition(id pgtype.UUID, position string) error {
	for other, p := range t.positions {
		if other != id && p == position {
			return fmt.Errorf("duplicate key value violates unique constraint (position %q)", position)
		}
	}
	t.positions[id] = position
	return nil
}

// order is the ids sorted by position, i.e. what a reader would see.
func (t *orderTable) order() []pgtype.UUID {
	ids := append([]pgtype.UUID(nil), t.ids...)
	for i := 1; i < len(ids); i++ {
		for j := i; j > 0 && t.positions[ids[j]] < t.positions[ids[j-1]]; j-- {
			ids[j], ids[j-1] = ids[j-1], ids[j]
		}
	}
	return ids
}

// move is MoveEntry's half of the dance: ask for the key, then write the
// moved row's own position, exactly as the plan and template services do.
func (t *orderTable) move(moved pgtype.UUID, after, before *pgtype.UUID) error {
	position, err := movedPosition(t.entries(), moved, after, before, t.reposition)
	if err != nil {
		return err
	}
	return t.reposition(moved, position)
}

// A respread writes the same evenly spread key set the collection was
// laid out from, so a row's new key is often one another row is still
// sitting on. Here the first two entries are dragged to the front until
// the head's fractional-indexing budget runs out, which leaves them on
// tiny keys while the last two keep theirs; dragging the last entry to
// the front then respreads, and every surviving row shifts up one slot
// onto its neighbour's live key. Without the temporary-key phase that is
// a unique violation, and the plan can never be reordered again.
func TestMovedPositionRespreadDoesNotCollideWithLiveKeys(t *testing.T) {
	table := newOrderTable(4)
	ids := table.order()
	for i := 0; i < 31; i++ {
		head := table.order()[0]
		mover := ids[i%2]
		if mover == head {
			mover = ids[(i+1)%2]
		}
		if err := table.move(mover, nil, &head); err != nil {
			t.Fatalf("drag %d to the front: %v", i, err)
		}
	}
	before := map[pgtype.UUID]string{}
	for id, position := range table.positions {
		before[id] = position
	}
	head := table.order()[0]
	if err := table.move(ids[len(ids)-1], nil, &head); err != nil {
		t.Fatalf("dragging the last entry to the front: %v", err)
	}
	moved := 0
	for id, position := range table.positions {
		if before[id] != position {
			moved++
		}
		if strings.HasPrefix(position, "~") {
			t.Fatalf("a temporary key was left behind: %q", position)
		}
	}
	if moved < 2 {
		t.Fatalf("expected the move to respread the whole collection, %d row(s) changed", moved)
	}
	if got, want := table.order()[0], ids[len(ids)-1]; got != want {
		t.Fatalf("the moved entry is not at the front")
	}
}

// Dragging the last entry to the front over and over exhausts the head's
// budget every ~31 moves, so the collection is respread again and again.
// Each round has to leave a usable order behind and no parked keys.
func TestMovedPositionSurvivesRepeatedRespreads(t *testing.T) {
	table := newOrderTable(4)
	for i := 0; i < 200; i++ {
		head := table.order()[0]
		last := table.order()[len(table.ids)-1]
		if err := table.move(last, nil, &head); err != nil {
			t.Fatalf("round %d: move to the front: %v", i, err)
		}
		if got := table.order()[0]; got != last {
			t.Fatalf("round %d: the moved entry is not at the front", i)
		}
		for _, position := range table.positions {
			if strings.HasPrefix(position, "~") {
				t.Fatalf("round %d: a temporary key was left behind: %q", i, position)
			}
		}
	}
}

// A respread keeps the order the move asked for, not just a legal set of
// keys: the moved entry sits right after the one it was dropped behind.
func TestMovedPositionRespreadKeepsTheRequestedOrder(t *testing.T) {
	table := newOrderTable(5)
	for i := 0; i < 60; i++ {
		order := table.order()
		moved := order[len(order)-1]
		if err := table.move(moved, &order[0], &order[1]); err != nil {
			t.Fatalf("round %d: %v", i, err)
		}
		if got := table.order()[1]; got != moved {
			t.Fatalf("round %d: the entry dropped behind the first is not second", i)
		}
	}
}
