package siteswap

import (
	"fmt"
	"strings"

	"github.com/gottschali/go-juggle/pkg/graph"
)

// syncState is the landing schedule of a solo sync pattern. Its two hands
// throw together on every other beat and nothing lands in between, so the
// state counts throws rather than beats: for the left hand and for the
// right, how many props land on each coming throw, the current one first.
// It is written as the two rows, left first, joined by a bar: 11|10 is
// three props, the left hand throwing one now with another landing in it
// on the next throw, the right hand throwing one now.
//
// As a Sequence it interleaves the hands, left then right on each throw,
// so Get(2k) is the left hand's count k throws ahead and Get(2k+1) the
// right hand's.
type syncState [2][]int

// NewSyncState creates the state of a solo sync pattern from its string
// representation: the left hand's row, a bar, and the right hand's, each
// counting the props landing on each coming throw, 11|10 for three props.
func NewSyncState(s string) (State, error) {
	st, err := parseSyncState(s)
	if err != nil {
		return nil, err
	}
	return st, nil
}

// parseSyncState reads a sync state as String writes it.
func parseSyncState(s string) (syncState, error) {
	left, right, ok := strings.Cut(s, "|")
	if !ok || strings.Contains(right, "|") {
		return syncState{}, fmt.Errorf("a sync state is two rows joined by a bar: %q", s)
	}
	var st syncState
	for hand, row := range []string{left, right} {
		st[hand] = make([]int, 0, len(row))
		for _, r := range row {
			if r < '0' || r > '9' {
				return syncState{}, fmt.Errorf("invalid character %q in sync state %q", r, s)
			}
			st[hand] = append(st[hand], int(r-'0'))
		}
	}
	return st.trimmed(), nil
}

// trimmed is the state without the throws at its end that nothing lands
// on, in either hand, with both rows as long.
func (st syncState) trimmed() syncState {
	n := max(len(st[0]), len(st[1]))
	at := func(hand, i int) int {
		if i < len(st[hand]) {
			return st[hand][i]
		}
		return 0
	}
	for n > 0 && at(0, n-1) == 0 && at(1, n-1) == 0 {
		n--
	}
	var out syncState
	for hand := range st {
		out[hand] = make([]int, n)
		for i := range n {
			out[hand][i] = at(hand, i)
		}
	}
	return out
}

func (st syncState) String() string {
	var sb strings.Builder
	for hand, row := range st {
		if hand > 0 {
			sb.WriteString("|")
		}
		for _, v := range row {
			sb.WriteString(Height(v).String())
		}
	}
	return sb.String()
}

// MarshalJSON encodes the sync state as its string representation, as
// VanillaState and multiplexState do.
func (st syncState) MarshalJSON() ([]byte, error) {
	return []byte(`"` + st.String() + `"`), nil
}

// Props returns the number of props in the state.
func (st syncState) Props() int {
	n := 0
	for _, row := range st {
		for _, v := range row {
			n += v
		}
	}
	return n
}

func (st syncState) Normalize() State {
	return st.trimmed()
}

func (st syncState) Len() int {
	return 2 * max(len(st[0]), len(st[1]))
}

func (st syncState) Get(i int) int {
	row := st[i%2]
	if i/2 < len(row) {
		return row[i/2]
	}
	return 0
}

func (st syncState) Set(i int, v int) Sequence[int] {
	n := max(len(st[0]), len(st[1]), i/2+1)
	var out syncState
	for hand, row := range st {
		out[hand] = make([]int, n)
		copy(out[hand], row)
	}
	out[i%2][i/2] = v
	return out
}

// ground reports whether the props land as early as they can: every throw
// before the last one anything lands on catches a prop in both hands.
// Three props have two ground states, 11|10 and 10|11.
func (st syncState) ground() bool {
	st = st.trimmed()
	for i := range len(st[0]) - 1 {
		if st[0][i] != 1 || st[1][i] != 1 {
			return false
		}
	}
	n := len(st[0])
	return n == 0 || (st[0][n-1] <= 1 && st[1][n-1] <= 1)
}

// syncThrows are the throws of both hands of a solo sync pattern at once,
// one edge of its state graph.
type syncThrows struct {
	// label is the throws as written, (4,2x).
	label string
	// throws are the single throws, the left hand's first, a 0 for a hand
	// that throws nothing; heights are their heights, one each.
	throws  []string
	heights []int
}

// soloSync reports whether the pattern is one juggler's sync pattern, the
// one kind of pattern with more than one hand that has a state graph.
func (p *pattern) soloSync() bool {
	return p.handsPer == 2 && p.hands == 2 && !p.poly()
}

// syncStates returns the states of a solo sync pattern before each of its
// pairs of throws.
func (p *pattern) syncStates() []syncState {
	all := p.states()
	sts := make([]syncState, 0, len(all)/p.step)
	for _, t := range p.throwingBeats() {
		var st syncState
		for hand := range st {
			// the odd beats in between land nothing
			for i := 0; i < len(all[t][hand]); i += p.step {
				st[hand] = append(st[hand], all[t][hand][i])
			}
		}
		sts = append(sts, st.trimmed())
	}
	return sts
}

// syncThrowsAt returns the throws a solo sync pattern makes on beat t.
func (p *pattern) syncThrowsAt(t int) syncThrows {
	var sb strings.Builder
	p.writeBeat(&sb, t, 0)
	out := syncThrows{label: sb.String()}
	for hand, throws := range p.throws[t] {
		if len(throws) == 0 {
			out.throws = append(out.throws, "0")
			out.heights = append(out.heights, 0)
		}
		for _, th := range throws {
			s := th.height.String()
			if th.to != hand {
				s += "x"
			}
			out.throws = append(out.throws, s)
			out.heights = append(out.heights, int(th.height))
		}
	}
	return out
}

// syncStateGraph is the state graph of a solo sync pattern: its own
// states, and the throws it makes between them.
func (p *pattern) syncStateGraph() *StateGraph {
	g := newSyncStateGraph()
	sts := p.syncStates()
	for i, t := range p.throwingBeats() {
		g.addSyncEdge(sts[i].String(), sts[(i+1)%len(sts)].String(), p.syncThrowsAt(t))
	}
	return g
}

// syncHandOption is where one hand's throw can go: a 0 for an empty hand,
// else an even height, straight or crossed.
type syncHandOption struct {
	text   string
	height int
	// lands is the hand it lands in, -1 for none; slot is how many throws
	// after the next one it lands on.
	lands, slot int
}

// syncHandOptions returns the throws a hand can make with throws up to
// width pairs ahead: none if it holds no prop, else every even height
// straight or crossed, lowest first.
func syncHandOptions(hand int, holding bool, width int) []syncHandOption {
	if !holding {
		return []syncHandOption{{text: "0", lands: -1}}
	}
	out := make([]syncHandOption, 0, 2*width)
	for k := 1; k <= width; k++ {
		h := Height(2 * k)
		out = append(out,
			syncHandOption{text: h.String(), height: int(h), lands: hand, slot: k - 1},
			syncHandOption{text: h.String() + "x", height: int(h), lands: 1 - hand, slot: k - 1},
		)
	}
	return out
}

// NewSyncGraph creates the state graph of solo sync patterns with exactly
// the given number of props and throws up to maxHeight, without multiplex:
// every sync state they can be in, and every pair of throws between two of
// them. A sync throw is even, so an odd maxHeight allows only the even
// height below it.
func NewSyncGraph(props int, maxHeight Height) *StateGraph {
	g := newSyncStateGraph()
	width := int(maxHeight) / 2
	if props < 0 || props > 2*width {
		return g
	}
	mask := VanillaState(1)<<width - 1
	for m := range enumerateStatesBitwise(props) {
		if m>>(2*width) != 0 {
			break
		}
		from := [2]VanillaState{m & mask, m >> width}
		fromID := syncStateFromBits(from, width).String()
		g.g.AddNode(fromID)
		lefts := syncHandOptions(0, from[0].isBitSet(0), width)
		rights := syncHandOptions(1, from[1].isBitSet(0), width)
		for _, l := range lefts {
			for _, r := range rights {
				next := [2]VanillaState{from[0] >> 1, from[1] >> 1}
				if !landSyncThrow(&next, l) || !landSyncThrow(&next, r) {
					continue
				}
				g.addSyncEdge(fromID, syncStateFromBits(next, width).String(), syncThrows{
					label:   "(" + l.text + "," + r.text + ")",
					throws:  []string{l.text, r.text},
					heights: []int{l.height, r.height},
				})
			}
		}
	}
	return g
}

// landSyncThrow puts a throw's prop into the state after it, reporting
// false if another prop lands there already.
func landSyncThrow(next *[2]VanillaState, t syncHandOption) bool {
	if t.lands < 0 {
		return true
	}
	if next[t.lands].isBitSet(t.slot) {
		return false
	}
	next[t.lands] = next[t.lands].setBit(t.slot)
	return true
}

// syncStateFromBits makes a sync state from a bitmask per hand.
func syncStateFromBits(bits [2]VanillaState, width int) syncState {
	var st syncState
	for hand, b := range bits {
		st[hand] = make([]int, width)
		for i := range width {
			if b.isBitSet(i) {
				st[hand][i] = 1
			}
		}
	}
	return st.trimmed()
}

// NumSyncStates is how many states NewSyncGraph has for this many props and
// this maximum throw height: the ways to place the props in the two hands'
// maxHeight/2 throws ahead.
func NumSyncStates(props int, maxHeight Height) int {
	return choose(2*(int(maxHeight)/2), props)
}

// syncEdgeKey identifies a sync edge by its target and throws, which tell
// apart the edges between the same two states.
func syncEdgeKey(to string, t syncThrows) string {
	return to + "\x00" + t.label
}

// compactSync merges the sync edges that join the same two states with the
// same throws, which a pattern repeated makes.
func (g *StateGraph) compactSync() {
	out := newSyncStateGraph()
	for _, from := range g.Nodes() {
		out.g.AddNode(from)
		seen := map[string]bool{}
		for i, to := range g.g.Neighbors(from) {
			t := g.sync[from][i]
			if key := syncEdgeKey(to, t); !seen[key] {
				seen[key] = true
				out.addSyncEdge(from, to, t)
			}
		}
	}
	*g = *out
}

// syncNode is the JSON node of a sync state.
func syncNode(id string) GraphNode {
	n := GraphNode{ID: id, Label: id}
	if st, err := parseSyncState(id); err == nil {
		n.Props = st.Props()
		n.Ground = st.ground()
	}
	return n
}

func newSyncStateGraph() *StateGraph {
	return &StateGraph{g: graph.NewGraph[string](), sync: map[string][]syncThrows{}}
}

func (g *StateGraph) addSyncEdge(from, to string, t syncThrows) {
	g.g.AddEdge(from, to)
	g.sync[from] = append(g.sync[from], t)
}

// syncStatesAsStates is syncStates as the Siteswap reports them.
func (p *pattern) syncStatesAsStates() []State {
	var sts []State
	for _, st := range p.syncStates() {
		sts = append(sts, st)
	}
	return sts
}

// syncJSON is JSON for a graph of sync states.
func (g *StateGraph) syncJSON() GraphJSON {
	nodeIDs := g.Nodes()
	out := GraphJSON{Nodes: make([]GraphNode, 0, len(nodeIDs)), Edges: make([]GraphEdge, 0)}
	for _, from := range nodeIDs {
		out.Nodes = append(out.Nodes, syncNode(from))
		for i, to := range g.g.Neighbors(from) {
			t := g.sync[from][i]
			out.Edges = append(out.Edges, GraphEdge{
				From:    from,
				To:      to,
				Throws:  t.throws,
				Label:   t.label,
				Heights: t.heights,
			})
		}
	}
	return out
}
