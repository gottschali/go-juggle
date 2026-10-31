package service

import (
	"fmt"
	"maps"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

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
	for i := range 31 {
		head := table.order()[0]
		mover := ids[i%2]
		if mover == head {
			mover = ids[(i+1)%2]
		}
		require.NoError(t, table.move(mover, nil, &head), "drag %d to the front", i)
	}
	before := map[pgtype.UUID]string{}
	maps.Copy(before, table.positions)
	head := table.order()[0]
	require.NoError(t, table.move(ids[len(ids)-1], nil, &head), "dragging the last entry to the front")
	moved := 0
	for id, position := range table.positions {
		if before[id] != position {
			moved++
		}
		require.False(t, strings.HasPrefix(position, "~"))
	}
	require.GreaterOrEqual(t, moved, 2)
	got, want := table.order()[0], ids[len(ids)-1]
	require.Equal(t, want, got, "the moved entry is not at the front")
}

// Dragging the last entry to the front over and over exhausts the head's
// budget every ~31 moves, so the collection is respread again and again.
// Each round has to leave a usable order behind and no parked keys.
func TestMovedPositionSurvivesRepeatedRespreads(t *testing.T) {
	table := newOrderTable(4)
	for i := range 200 {
		head := table.order()[0]
		last := table.order()[len(table.ids)-1]
		require.NoError(t, table.move(last, nil, &head), "round %d: move to the front", i)
		got := table.order()[0]
		require.Equal(t, last, got, "round %d: the moved entry is not at the front", i)
		for _, position := range table.positions {
			require.False(t, strings.HasPrefix(position, "~"))
		}
	}
}

// A respread keeps the order the move asked for, not just a legal set of
// keys: the moved entry sits right after the one it was dropped behind.
func TestMovedPositionRespreadKeepsTheRequestedOrder(t *testing.T) {
	table := newOrderTable(5)
	for i := range 60 {
		order := table.order()
		moved := order[len(order)-1]
		require.NoError(t, table.move(moved, &order[0], &order[1]), "round %d", i)
		got := table.order()[1]
		require.Equal(t, moved, got, "round %d: the entry dropped behind the first is not second", i)
	}
}
