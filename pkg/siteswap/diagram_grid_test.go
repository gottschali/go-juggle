package siteswap

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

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

func TestBuildDiagramGridRefusesWhatCannotBeDrawn(t *testing.T) {
	for _, tc := range []struct {
		name          string
		props, height int
	}{
		{"no props", 0, 5},
		{"negative props", -1, 5},
		{"no height", 3, 0},
		{"a height below the props", 5, 3},
	} {
		t.Run(tc.name, func(t *testing.T) {
			_, err := BuildDiagramGrid(tc.props, tc.height)
			require.Error(t, err)
		})
	}
}

func TestPathForRefusesWhatDoesNotFit(t *testing.T) {
	grid := must.OK(BuildDiagramGrid(3, 5))(t, "BuildDiagramGrid")

	_, err := grid.PathFor(nil)
	require.Error(t, err, "no pattern")
	_, err = grid.PathFor(&Siteswap{Notation: "52", Valid: false})
	require.Error(t, err, "an invalid pattern")
	_, err = grid.PathFor(&Siteswap{Notation: "531", Valid: true, Props: 3})
	require.Error(t, err, "a valid pattern that was never given its states")
}

func TestRangeStep(t *testing.T) {
	assert.Equal(t, []int{3}, rangeStep(3, 3))
	assert.Equal(t, []int{1, 2, 3, 4}, rangeStep(1, 4), "up, both ends included")
	assert.Equal(t, []int{4, 3, 2, 1}, rangeStep(4, 1), "and down")
	assert.Equal(t, []int{-1, 0, 1}, rangeStep(-1, 1))
}

func TestAbs(t *testing.T) {
	assert.Equal(t, 0, abs(0))
	assert.Equal(t, 7, abs(7))
	assert.Equal(t, 7, abs(-7))
}

func TestDiagramPathDoesNotRepeatACell(t *testing.T) {
	p := &DiagramPath{}
	p.appendCell(CellRef{Row: 1, Col: 2})
	p.appendCell(CellRef{Row: 1, Col: 2})
	p.appendCell(CellRef{Row: 1, Col: 3})
	p.appendCell(CellRef{Row: 1, Col: 2})
	assert.Equal(t, []CellRef{{1, 2}, {1, 3}, {1, 2}}, p.Cells, "only a cell straight after itself is dropped")
}
