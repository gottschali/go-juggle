package siteswap

import (
	"fmt"
	"slices"
	"strings"

	"github.com/gottschali/go-juggle/pkg/prelude"
)

// Symbol values for a DiagramCell. They describe the main glyph of a cell in
// the transition diagram: the ground self-loop, a throw height, the vertical
// corridors (up/down), the diagonal "home" of a state, or an empty cell.
const (
	SymbolLoop  = "loop"  // ↻ ground state self-loop at (0,0)
	SymbolThrow = "throw" // a throw height (Throw field is set)
	SymbolUp    = "up"    // ↑ vertical corridor going up
	SymbolDown  = "down"  // ↓ vertical corridor going down
	SymbolDot   = "dot"   // · diagonal, a state's home
	SymbolEmpty = "empty" // blank cell
)

// Link values for a DiagramCell describe the horizontal connector drawn to the
// right of the main glyph (the corridors that run along a row).
const (
	LinkNone  = "none"
	LinkLeft  = "left"  // ←
	LinkRight = "right" // →
)

// DiagramState is a single state (a column/row header) of the transition
// diagram. Bits is indexed by beat (0..height-1) and mirrors the binary header
// rows of the ASCII diagram.
type DiagramState struct {
	ID    string `json:"id" example:"111" doc:"State notation, used as identifier"`
	Label string `json:"label" example:"111" doc:"Display label for the state"`
	Props int    `json:"props" example:"3" doc:"Number of props in this state"`
	Bits  []bool `json:"bits" doc:"Occupied beats, indexed by beat (0..height-1)"`
}

// DiagramCell is one cell of the N×N transition matrix. A throw at (Row, Col)
// is the throw that takes state[Col] to state[Row].
type DiagramCell struct {
	Row    int    `json:"row"`
	Col    int    `json:"col"`
	Symbol string `json:"symbol" doc:"loop | throw | up | down | dot | empty"`
	Throw  string `json:"throw,omitempty" doc:"Throw height when symbol is throw"`
	Link   string `json:"link" doc:"Horizontal corridor connector: none | left | right"`
}

// DiagramGrid is the structured form of the state-transition diagram. It carries
// enough information for a client to render the diagram as a table and to walk
// it interactively, and the ASCII representation is derived from it.
type DiagramGrid struct {
	Props  int             `json:"props" example:"3"`
	Height int             `json:"height" example:"5"`
	States []DiagramState  `json:"states" doc:"Ordered states (columns/rows of the matrix)"`
	Cells  [][]DiagramCell `json:"cells" doc:"Rows of N cells each"`
}

// CellRef points at a cell in the grid by its row and column.
type CellRef struct {
	Row int `json:"row"`
	Col int `json:"col"`
}

// DiagramPath is the ordered set of cells a siteswap pattern traces through the
// transition diagram, used to highlight the pattern on top of the grid.
type DiagramPath struct {
	Notation string    `json:"notation" example:"531"`
	Props    int       `json:"props" example:"3"`
	Prime    bool      `json:"prime" example:"true"`
	Cells    []CellRef `json:"cells" doc:"Ordered cells to highlight"`
	Throws   []string  `json:"throws" doc:"Throw of each transition, in order"`
	States   []string  `json:"states" doc:"State ids visited, in order"`
}

// BuildDiagramGrid builds the structured transition diagram for the given number
// of props and maximum throw height. The same validation and layout rules as the
// ASCII Diagram are used, so DiagramGrid.ASCII reproduces Diagram exactly.
func BuildDiagramGrid(props, height int) (*DiagramGrid, error) {
	if props <= 0 {
		return nil, fmt.Errorf("props must be positive, got %d", props)
	}
	if height <= 0 {
		return nil, fmt.Errorf("height must be positive, got %d", height)
	}
	if height < props {
		return nil, fmt.Errorf("height (%d) must be at least as large as props (%d)", height, props)
	}

	states := slices.Collect(EnumerateStates(props, Height(height)))

	grid := &DiagramGrid{
		Props:  props,
		Height: height,
		States: make([]DiagramState, len(states)),
		Cells:  make([][]DiagramCell, len(states)),
	}
	for k, s := range states {
		bits := make([]bool, height)
		for b := range height {
			bits[b] = s.isBitSet(b)
		}
		grid.States[k] = DiagramState{
			ID:    s.String(),
			Label: s.String(),
			Props: s.Props(),
			Bits:  bits,
		}
	}

	// The cell layout mirrors Diagram exactly: for each row state we walk its
	// predecessors (reversed) across the columns, marking throws, vertical
	// corridors (↑/↓) and horizontal corridors (←/→).
	stopDown := make([]bool, len(states))
	startUp := make([]bool, len(states))
	for i, s := range states {
		prevs, heights := s.PreviousStates(Height(height))
		slices.Reverse(prevs)
		slices.Reverse(heights)
		row := make([]DiagramCell, len(states))
		j := 0
		for k, s2 := range states {
			cell := DiagramCell{Row: i, Col: k, Symbol: SymbolEmpty, Link: LinkNone}
			switch {
			case i == 0 && k == 0:
				cell.Symbol = SymbolLoop
				j++
			case j < len(prevs) && StatesEqual(prevs[j], s2):
				h := heights[j]
				cell.Symbol = SymbolThrow
				cell.Throw = h.String()
				j++
				if h == Height(height) || h == 0 {
					stopDown[k] = true
				}
				startUp[k] = true
			case i == k:
				cell.Symbol = SymbolDot
			case i < k && startUp[k]:
				cell.Symbol = SymbolUp
			case i > k && !stopDown[k]:
				cell.Symbol = SymbolDown
			}

			switch {
			case 0 < j && j < len(prevs) && i <= k:
				cell.Link = LinkLeft
			case 0 < j && j <= len(prevs) && k < i:
				cell.Link = LinkRight
			}
			row[k] = cell
		}
		grid.Cells[i] = row
	}
	return grid, nil
}

// ASCII renders the grid in the original textual diagram format.
func (g *DiagramGrid) ASCII() string {
	var sb strings.Builder
	n := len(g.States)
	width := n*2 - 1
	border := "|" + strings.Repeat("-", width) + "|\n"

	sb.WriteString(border)
	for b := g.Height - 1; b >= 0; b-- {
		sb.WriteString("|")
		for _, st := range g.States {
			if st.Bits[b] {
				sb.WriteString("1|")
			} else {
				sb.WriteString("0|")
			}
		}
		sb.WriteString("\n")
	}
	sb.WriteString(border)

	for _, row := range g.Cells {
		sb.WriteRune('|')
		for k, cell := range row {
			sb.WriteString(cellSymbolGlyph(cell))
			sb.WriteString(cellLinkGlyph(cell, k == n-1))
		}
		sb.WriteRune('\n')
	}
	sb.WriteString(border)
	return sb.String()
}

func cellSymbolGlyph(c DiagramCell) string {
	switch c.Symbol {
	case SymbolLoop:
		return "↻"
	case SymbolThrow:
		return c.Throw
	case SymbolUp:
		return "↑"
	case SymbolDown:
		return "↓"
	case SymbolDot:
		return "·"
	default:
		return " "
	}
}

func cellLinkGlyph(c DiagramCell, lastCol bool) string {
	switch c.Link {
	case LinkLeft:
		return "←"
	case LinkRight:
		return "→"
	default:
		if lastCol {
			return "|"
		}
		return " "
	}
}

// PathFor returns the ordered cells the given siteswap traces through the grid.
// The pattern's props must match the grid and every state it visits must be
// present in the grid (otherwise the height is too small to contain it).
func (g *DiagramGrid) PathFor(ss *Siteswap) (*DiagramPath, error) {
	if ss == nil || !ss.Valid {
		return nil, fmt.Errorf("pattern is not a valid siteswap")
	}
	if ss.Props != g.Props {
		return nil, fmt.Errorf("pattern has %d props but diagram has %d", ss.Props, g.Props)
	}
	if len(ss.States) == 0 {
		return nil, fmt.Errorf("pattern has no states")
	}

	index := make(map[string]int, len(g.States))
	for i, st := range g.States {
		index[st.ID] = i
	}

	path := &DiagramPath{
		Notation: ss.Notation,
		Props:    g.Props,
		Prime:    ss.IsPrime,
	}
	for _, st := range ss.States {
		path.States = append(path.States, st.String())
	}

	n := len(ss.States)
	for i := range n {
		u := ss.States[i]
		v := ss.States[(i+1)%n]
		colIdx, ok := index[u.String()]
		if !ok {
			return nil, fmt.Errorf("state %q is not in the diagram (height too small?)", u.String())
		}
		rowIdx, ok := index[v.String()]
		if !ok {
			return nil, fmt.Errorf("state %q is not in the diagram (height too small?)", v.String())
		}

		ts, ok := Adjacent(u, v)
		if !ok {
			return nil, fmt.Errorf("no transition from %q to %q", u.String(), v.String())
		}
		path.Throws = append(path.Throws, prelude.JoinStringer(ts, ""))

		// Vertical corridor down/up column colIdx to the throw cell, then the
		// horizontal corridor along row rowIdx back to the diagonal home of v.
		for _, r := range rangeStep(colIdx, rowIdx) {
			path.appendCell(CellRef{Row: r, Col: colIdx})
		}
		for _, c := range rangeStep(colIdx, rowIdx) {
			path.appendCell(CellRef{Row: rowIdx, Col: c})
		}
	}
	return path, nil
}

// appendCell adds a cell unless it repeats the previous one, so the shared
// junctions between consecutive segments are not duplicated.
func (p *DiagramPath) appendCell(c CellRef) {
	if n := len(p.Cells); n > 0 && p.Cells[n-1] == c {
		return
	}
	p.Cells = append(p.Cells, c)
}

// rangeStep returns the inclusive sequence of integers from a to b.
func rangeStep(a, b int) []int {
	if a == b {
		return []int{a}
	}
	step := 1
	if b < a {
		step = -1
	}
	out := make([]int, 0, abs(b-a)+1)
	for i := a; ; i += step {
		out = append(out, i)
		if i == b {
			break
		}
	}
	return out
}

func abs(x int) int {
	if x < 0 {
		return -x
	}
	return x
}
