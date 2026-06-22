package siteswap

import (
	"os"
	"slices"
	"testing"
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
			if err != nil {
				t.Fatalf("read golden %s: %v", golden, err)
			}

			got, err := Diagram(c.props, c.height)
			if err != nil {
				t.Fatalf("Diagram(%d,%d): %v", c.props, c.height, err)
			}
			if got != string(want) {
				t.Errorf("Diagram(%d,%d) mismatch:\n--- got ---\n%s\n--- want ---\n%s",
					c.props, c.height, got, want)
			}

			grid, err := BuildDiagramGrid(c.props, c.height)
			if err != nil {
				t.Fatalf("BuildDiagramGrid(%d,%d): %v", c.props, c.height, err)
			}
			if grid.ASCII() != string(want) {
				t.Errorf("grid.ASCII(%d,%d) does not match golden", c.props, c.height)
			}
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
	grid, err := BuildDiagramGrid(3, 5)
	if err != nil {
		t.Fatalf("BuildDiagramGrid: %v", err)
	}
	// 3 props, height 5 -> 10 reachable states.
	if len(grid.States) != 10 {
		t.Fatalf("expected 10 states, got %d", len(grid.States))
	}
	if len(grid.Cells) != 10 {
		t.Fatalf("expected 10 rows, got %d", len(grid.Cells))
	}
	for r, row := range grid.Cells {
		if len(row) != 10 {
			t.Fatalf("row %d: expected 10 cells, got %d", r, len(row))
		}
	}
	// Ground state is first and carries the self-loop at (0,0).
	if grid.States[0].ID != "111" {
		t.Errorf("expected ground state 111 first, got %q", grid.States[0].ID)
	}
	if grid.Cells[0][0].Symbol != SymbolLoop {
		t.Errorf("expected loop at (0,0), got %q", grid.Cells[0][0].Symbol)
	}
	// Each state header carries height bits.
	for _, st := range grid.States {
		if len(st.Bits) != 5 {
			t.Errorf("state %q: expected 5 bits, got %d", st.ID, len(st.Bits))
		}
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
	if err != nil {
		t.Fatalf("BuildDiagramGrid: %v", err)
	}

	t.Run("531 is prime", func(t *testing.T) {
		ss, err := New("531")
		if err != nil {
			t.Fatalf("New(531): %v", err)
		}
		path, err := grid.PathFor(ss)
		if err != nil {
			t.Fatalf("PathFor(531): %v", err)
		}
		if !path.Prime {
			t.Errorf("531 should be prime")
		}
		if !slices.Equal(path.Throws, []string{"5", "3", "1"}) {
			t.Errorf("throws = %v, want [5 3 1]", path.Throws)
		}
		// The path starts at the ground home (0,0), is a connected grid walk,
		// and every cell it crosses is navigable (a symbol or a corridor link).
		if len(path.Cells) == 0 {
			t.Fatal("expected non-empty path")
		}
		first := path.Cells[0]
		if first.Row != 0 || first.Col != 0 {
			t.Errorf("first cell = %+v, want (0,0)", first)
		}
		for idx, c := range path.Cells {
			if c.Row < 0 || c.Row >= len(grid.Cells) || c.Col < 0 || c.Col >= len(grid.Cells) {
				t.Fatalf("cell %+v out of bounds", c)
			}
			cell := grid.Cells[c.Row][c.Col]
			if cell.Symbol == SymbolEmpty && cell.Link == LinkNone {
				t.Errorf("path crosses unnavigable cell %+v", c)
			}
			if idx > 0 {
				prev := path.Cells[idx-1]
				if abs(c.Row-prev.Row)+abs(c.Col-prev.Col) != 1 {
					t.Errorf("path not a single step from %+v to %+v", prev, c)
				}
			}
		}
	})

	t.Run("3 is a ground self-loop", func(t *testing.T) {
		ss, err := New("3")
		if err != nil {
			t.Fatalf("New(3): %v", err)
		}
		path, err := grid.PathFor(ss)
		if err != nil {
			t.Fatalf("PathFor(3): %v", err)
		}
		if !slices.Equal(path.Cells, []CellRef{{Row: 0, Col: 0}}) {
			t.Errorf("3 path = %v, want single (0,0) loop", path.Cells)
		}
		if !slices.Equal(path.Throws, []string{"3"}) {
			t.Errorf("3 throws = %v, want [3]", path.Throws)
		}
	})

	t.Run("531531 is composite", func(t *testing.T) {
		ss, err := New("531531")
		if err != nil {
			t.Fatalf("New(531531): %v", err)
		}
		path, err := grid.PathFor(ss)
		if err != nil {
			t.Fatalf("PathFor(531531): %v", err)
		}
		if path.Prime {
			t.Errorf("531531 should not be prime")
		}
	})

	t.Run("prop mismatch is rejected", func(t *testing.T) {
		four, err := New("534") // 4 props, does not fit a 3-prop diagram
		if err != nil {
			t.Fatalf("New(534): %v", err)
		}
		if _, err := grid.PathFor(four); err == nil {
			t.Errorf("expected error for prop mismatch")
		}
	})
}
