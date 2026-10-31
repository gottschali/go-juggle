package siteswap

import (
	"os"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

// TestDiagramASCIIRoundTrip guards against any change in the textual diagram:
// the structured grid must reproduce the captured golden output exactly, and
// Diagram itself must keep deriving from the grid.
func TestDiagramASCIIRoundTrip(t *testing.T) {
	cases := []struct{ props, height int }{
		{2, 3},
		{3, 4},
		{3, 5},
		{4, 6},
	}
	for _, c := range cases {
		t.Run(goldenName(c.props, c.height), func(t *testing.T) {
			golden := goldenName(c.props, c.height)
			want, err := os.ReadFile(golden)
			require.NoError(t, err, "read golden %s", golden)

			got, err := Diagram(c.props, c.height)
			require.NoError(t, err, "Diagram(%d,%d)", c.props, c.height)
			assert.Equal(t, string(want), got, "Diagram(%d,%d) mismatch:\n--- got ---\n%s\n--- want ---\n%s", c.props, c.height, got, want)

			grid := must.OK(BuildDiagramGrid(c.props, c.height))(t, "BuildDiagramGrid(%d,%d)", c.props, c.height)
			assert.Equal(t, string(want), grid.ASCII(), "grid.ASCII(%d,%d) does not match golden", c.props, c.height)
		})
	}
}

func goldenName(props, height int) string {
	return "testdata/diagram_" + itoa(props) + "_" + itoa(height) + ".txt"
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	var b []byte
	for n > 0 {
		b = append([]byte{byte('0' + n%10)}, b...)
		n /= 10
	}
	return string(b)
}

func TestBuildDiagramGridStructure(t *testing.T) {
	grid := must.OK(BuildDiagramGrid(3, 5))(t, "BuildDiagramGrid")
	// 3 props, height 5 -> 10 reachable states.
	require.Len(t, grid.States, 10)
	require.Len(t, grid.Cells, 10)
	for _, row := range grid.Cells {
		require.Len(t, row, 10)
	}
	// Ground state is first and carries the self-loop at (0,0).
	assert.Equal(t, "111", grid.States[0].ID)
	assert.Equal(t, SymbolLoop, grid.Cells[0][0].Symbol)
	// Each state header carries height bits.
	for _, st := range grid.States {
		assert.Len(t, st.Bits, 5, "state %q: expected 5 bits, got %d", st.ID, len(st.Bits))
	}
	// Diagonal cells (other than the ground loop) are state homes.
	for i := 1; i < len(grid.Cells); i++ {
		if grid.Cells[i][i].Symbol != SymbolDot && grid.Cells[i][i].Symbol != SymbolThrow {
			t.Errorf("diagonal (%d,%d): expected dot or throw, got %q", i, i, grid.Cells[i][i].Symbol)
		}
	}
}

func TestPathFor(t *testing.T) {
	grid, err := BuildDiagramGrid(3, 5)
	require.NoError(t, err, "BuildDiagramGrid")

	t.Run("531 is prime", func(t *testing.T) {
		ss, err := New("531")
		require.NoError(t, err, "New(531)")
		path := must.OK(grid.PathFor(ss))(t, "PathFor(531)")
		assert.True(t, path.Prime, "531 should be prime")
		assert.Equal(t, []string{"5", "3", "1"}, path.Throws)
		// The path starts at the ground home (0,0), is a connected grid walk,
		// and every cell it crosses is navigable (a symbol or a corridor link).
		require.NotEmpty(t, path.Cells, "expected non-empty path")
		first := path.Cells[0]
		assert.Equal(t, 0, first.Row)
		assert.Equal(t, 0, first.Col)
		for idx, c := range path.Cells {
			require.GreaterOrEqual(t, c.Row, 0)
			require.Less(t, c.Row, len(grid.Cells))
			require.GreaterOrEqual(t, c.Col, 0)
			require.Less(t, c.Col, len(grid.Cells))
			cell := grid.Cells[c.Row][c.Col]
			if cell.Symbol == SymbolEmpty && cell.Link == LinkNone {
				t.Errorf("path crosses unnavigable cell %+v", c)
			}
			if idx > 0 {
				prev := path.Cells[idx-1]
				assert.Equal(t, 1, abs(c.Row-prev.Row)+abs(c.Col-prev.Col))
			}
		}
	})

	t.Run("3 is a ground self-loop", func(t *testing.T) {
		ss, err := New("3")
		require.NoError(t, err, "New(3)")
		path := must.OK(grid.PathFor(ss))(t, "PathFor(3)")
		assert.Equal(t, []CellRef{{Row: 0, Col: 0}}, path.Cells)
		assert.Equal(t, []string{"3"}, path.Throws)
	})

	t.Run("531531 is composite", func(t *testing.T) {
		ss, err := New("531531")
		require.NoError(t, err, "New(531531)")
		path := must.OK(grid.PathFor(ss))(t, "PathFor(531531)")
		assert.False(t, path.Prime, "531531 should not be prime")
	})

	t.Run("prop mismatch is rejected", func(t *testing.T) {
		four, err := New("534") // 4 props, does not fit a 3-prop diagram
		require.NoError(t, err, "New(534)")
		_, err = grid.PathFor(four)
		assert.Error(t, err, "expected error for prop mismatch")
	})
}
