package siteswap

// This file is a port of the juggling graph data structures of jprime
// (https://github.com/jkboyce/jprime, MIT licensed, (C) Jack Boyce), namely
// src/common/Graph.cc and src/common/State.cc.
//
// The graph for `props` objects and maximum throw height `height` has one
// vertex per landing schedule ("state") with exactly `props` of the `height`
// slots filled, and one edge per legal throw between them. Prime patterns are
// exactly the simple cycles of this graph, which is what makes it the right
// structure for the search in search.go.
//
// Deviations from the C++ original are limited to idiom: states are bitmasks
// (VanillaState) rather than slot vectors, and the exclude/out matrices use
// variable length slices instead of fixed width rows with 0 terminators. The
// numbering scheme is kept exactly: state numbers run from 1 to numStates in
// ascending state order, index 0 is unused and doubles as "no such state".

import (
	"fmt"
	"slices"
)

// primeGraph is the juggling state graph for `props` objects and maximum throw
// height `height`.
//
// States are numbered 1..numStates in ascending order of their bitmask, so
// state number 1 is always the ground state. Sorting this way is what lets the
// search enumerate every prime cycle exactly once, from its lowest numbered
// state.
type primeGraph struct {
	props   int
	height  int
	exclude []bool // exclude[v] reports whether throw value v is disallowed

	// states
	numStates           int
	states              []VanillaState // 1-indexed, states[0] is unused
	cycleNum            []int          // state number -> shift cycle number
	maxStartStateUsable []int          // state i is reachable from start state s iff s <= maxStartStateUsable[i]

	// shift cycles
	numCycles      int
	numShortCycles int
	cyclePeriod    []int // cycle number -> period

	// transition matrices, indexed by state number then column
	outDegree   []int
	outMatrix   [][]int
	outThrowVal [][]Height
}

// newPrimeGraph builds the graph for `props` objects and maximum throw height
// `height`, excluding any throw value v for which exclude[v] is true.
//
// `exclude` may be nil, and is otherwise indexed by throw value, so it must
// have height+1 entries.
func newPrimeGraph(props int, height Height, exclude []bool) (*primeGraph, error) {
	h := int(height)
	if props < 1 {
		return nil, fmt.Errorf("prime graph: props must be at least 1, got %d", props)
	}
	if h < props {
		return nil, fmt.Errorf("prime graph: max height %d is less than the number of props %d", h, props)
	}
	if height > MaxThrowHeight {
		return nil, fmt.Errorf("prime graph: max height %d exceeds %d", height, MaxThrowHeight)
	}
	if exclude == nil {
		exclude = make([]bool, h+1)
	}
	if len(exclude) != h+1 {
		return nil, fmt.Errorf("prime graph: exclude has %d entries, want %d", len(exclude), h+1)
	}

	g := &primeGraph{
		props:   props,
		height:  h,
		exclude: slices.Clone(exclude),
	}
	g.states = append([]VanillaState{0}, genStates(props, h)...)
	g.numStates = len(g.states) - 1
	g.findShiftCycles()
	g.buildGraphMatrix()
	g.findMaxStartStateUsable()
	return g, nil
}

// genStates returns every h-slot state holding exactly b objects, in ascending
// order. Ascending bitmask order is the same ordering jprime's state_compare
// produces for states of equal object count and width.
func genStates(b, h int) []VanillaState {
	states := make([]VanillaState, 0, choose(h, b))
	// Gosper's hack: walk the b-bit subsets of h bits in increasing order.
	for v := uint(1)<<b - 1; v < uint(1)<<h; {
		states = append(states, VanillaState(v))
		c := v & -v
		r := v + c
		v = (((r ^ v) >> 2) / c) | r
	}
	return states
}

//------------------------------------------------------------------------------
// State operations, on states of fixed width `height`
//------------------------------------------------------------------------------

// upstream returns the next state upstream in s's shift cycle: the last slot
// moves to the front.
func (g *primeGraph) upstream(s VanillaState) VanillaState {
	mask := VanillaState(1)<<g.height - 1
	return ((s << 1) | (s >> (g.height - 1))) & mask
}

// downstream returns the next state downstream in s's shift cycle: the first
// slot moves to the back.
func (g *primeGraph) downstream(s VanillaState) VanillaState {
	return (s >> 1) | ((s & 1) << (g.height - 1))
}

// statenum returns the number of state s, or 0 if it is not in the graph.
func (g *primeGraph) statenum(s VanillaState) int {
	i, ok := slices.BinarySearch(g.states[1:g.numStates+1], s)
	if !ok {
		return 0
	}
	return i + 1
}

// advanceState returns the state number reached from state `statenum` by a
// throw of value v, or 0 if that throw is not allowed.
func (g *primeGraph) advanceState(statenum int, v Height) int {
	s := g.states[statenum]
	if v > 0 && !s.isBitSet(0) {
		return 0 // no object to throw
	}
	if int(v) < g.height && s.isBitSet(int(v)) {
		return 0 // collision with a previous throw (and v == 0 with a full slot 0)
	}
	if int(v) > g.height {
		return 0 // out of range
	}
	next := s >> 1
	if v > 0 {
		next = next.setBit(int(v) - 1)
	}
	return g.statenum(next)
}

//------------------------------------------------------------------------------
// Construction
//------------------------------------------------------------------------------

// findShiftCycles partitions the states into shift cycles, filling in cycleNum,
// cyclePeriod, numCycles and numShortCycles.
//
// A shift cycle is an orbit of the rotation on states; its states are connected
// by the shift throws 0 and `height`, which are the only throws that never
// leave the cycle.
func (g *primeGraph) findShiftCycles() {
	const unassigned = -1
	g.cycleNum = make([]int, g.numStates+1)
	for i := range g.cycleNum {
		g.cycleNum[i] = unassigned
	}
	g.cyclePeriod = nil
	g.numCycles = 0
	g.numShortCycles = 0

	cycleStates := make([]int, g.height)
	for i := 1; i <= g.numStates; i++ {
		if g.cycleNum[i] != unassigned {
			continue
		}

		s := g.states[i]
		periodFound := false
		newShiftCycle := true
		cyclePeriod := g.height

		for j := range g.height {
			s = g.upstream(s)
			k := g.statenum(s)
			cycleStates[j] = k
			if k == 0 {
				continue
			}
			if k == i && !periodFound {
				cyclePeriod = j + 1
				periodFound = true
			} else if k < i {
				// a lower numbered state on this cycle already claimed it
				newShiftCycle = false
			}
		}

		if !newShiftCycle {
			continue
		}
		for _, k := range cycleStates {
			if k > 0 {
				g.cycleNum[k] = g.numCycles
			}
		}
		g.cyclePeriod = append(g.cyclePeriod, cyclePeriod)
		if cyclePeriod < g.height {
			g.numShortCycles++
		}
		g.numCycles++
	}
}

// buildGraphMatrix fills in the out-edges of every state.
//
// Columns are ordered by descending throw value, so the search tries the
// biggest throws first, as jprime does.
func (g *primeGraph) buildGraphMatrix() {
	g.outDegree = make([]int, g.numStates+1)
	g.outMatrix = make([][]int, g.numStates+1)
	g.outThrowVal = make([][]Height, g.numStates+1)

	for i := 1; i <= g.numStates; i++ {
		for v := g.height; v >= 0; v-- {
			if g.exclude[v] {
				continue
			}
			k := g.advanceState(i, Height(v))
			if k == 0 {
				continue
			}
			g.outMatrix[i] = append(g.outMatrix[i], k)
			g.outThrowVal[i] = append(g.outThrowVal[i], Height(v))
		}
		g.outDegree[i] = len(g.outMatrix[i])
	}
}

// findMaxStartStateUsable fills in maxStartStateUsable, where state i can take
// part in a pattern rooted at `start` if and only if start <= maxStartStateUsable[i].
//
// Raising the start state removes the states below it from the graph, which can
// cascade: a state whose every out-edge led into removed states is itself
// unreachable, and so on.
//
// jprime recomputes the whole propagation for every start state. Because a
// state that has gone unusable never comes back as the start state rises, the
// same table falls out of walking the start states once and propagating only
// the removals each step, which is linear in the graph rather than quadratic.
// The state removed while serving start state `s` was last usable at `s-1`.
func (g *primeGraph) findMaxStartStateUsable() {
	g.maxStartStateUsable = make([]int, g.numStates+1)
	inMatrix := g.inEdges()
	usable := make([]bool, g.numStates+1)
	outDegree := make([]int, g.numStates+1)
	inDegree := make([]int, g.numStates+1)

	for i := 1; i <= g.numStates; i++ {
		usable[i] = true
		g.maxStartStateUsable[i] = g.numStates
		outDegree[i] = g.outDegree[i]
		inDegree[i] = len(inMatrix[i])
	}

	var pending []int
	remove := func(i, start int) {
		if i < 1 || !usable[i] {
			return
		}
		usable[i] = false
		g.maxStartStateUsable[i] = start - 1
		pending = append(pending, i)
	}
	propagate := func(start int) {
		for len(pending) > 0 {
			i := pending[len(pending)-1]
			pending = pending[:len(pending)-1]
			for _, to := range g.outMatrix[i] {
				if inDegree[to]--; inDegree[to] == 0 {
					remove(to, start)
				}
			}
			for _, from := range inMatrix[i] {
				if outDegree[from]--; outDegree[from] == 0 {
					remove(from, start)
				}
			}
		}
	}

	// states that are stranded before any start state is raised
	for i := 1; i <= g.numStates; i++ {
		if outDegree[i] == 0 || inDegree[i] == 0 {
			remove(i, 1)
		}
	}
	propagate(1)

	for start := 1; start <= g.numStates; start++ {
		remove(start-1, start)
		propagate(start)
	}
}

// inEdges returns the reverse adjacency of the graph, indexed by state number.
func (g *primeGraph) inEdges() [][]int {
	in := make([][]int, g.numStates+1)
	for i := 1; i <= g.numStates; i++ {
		for _, to := range g.outMatrix[i] {
			in[to] = append(in[to], i)
		}
	}
	return in
}

// updateUsableStates propagates unusability through the graph, by repeatedly
// removing links into unusable states and then marking as unusable any state
// left with no in-edges or no out-edges. The input is updated in place.
func (g *primeGraph) updateUsableStates(usable []bool) {
	usableOutDegree := slices.Clone(g.outDegree)
	usableInDegree := make([]int, g.numStates+1)

	for {
		changed := false

		for i := 1; i <= g.numStates; i++ {
			if !usable[i] {
				usableOutDegree[i] = 0
				continue
			}
			out := 0
			for _, to := range g.outMatrix[i] {
				if usable[to] {
					out++
				}
			}
			if usableOutDegree[i] != out {
				usableOutDegree[i] = out
				changed = true
			}
		}

		clear(usableInDegree)
		for i := 1; i <= g.numStates; i++ {
			if !usable[i] {
				continue
			}
			if usableOutDegree[i] == 0 {
				usable[i] = false
				changed = true
				continue
			}
			for _, to := range g.outMatrix[i] {
				usableInDegree[to]++
			}
		}

		for i := 1; i <= g.numStates; i++ {
			if usable[i] && usableInDegree[i] == 0 {
				usable[i] = false
				changed = true
			}
		}

		if !changed {
			return
		}
	}
}

// validate removes the states and links that can never be part of a pattern,
// renumbering the remaining states.
//
// It must be called after any edit that removes links or states. State number 1
// (the ground state) is never removed or renumbered; every other state number
// may change.
func (g *primeGraph) validate() {
	usable := make([]bool, g.numStates+1)
	for i := range usable {
		usable[i] = true
	}
	g.updateUsableStates(usable)

	// work out the new state numbers
	newNum := make([]int, g.numStates+1)
	next := 1
	for i := 1; i <= g.numStates; i++ {
		if usable[i] {
			newNum[i] = next
			next++
		}
	}

	for i := 1; i <= g.numStates; i++ {
		ni := newNum[i]
		if ni == 0 {
			continue
		}
		g.states[ni] = g.states[i]
		g.cycleNum[ni] = g.cycleNum[i]

		matrix := g.outMatrix[i][:0:0]
		throws := g.outThrowVal[i][:0:0]
		for j, to := range g.outMatrix[i] {
			if newNum[to] != 0 {
				matrix = append(matrix, newNum[to])
				throws = append(throws, g.outThrowVal[i][j])
			}
		}
		g.outMatrix[ni] = matrix
		g.outThrowVal[ni] = throws
		g.outDegree[ni] = len(matrix)
	}

	g.numStates = next - 1
	g.states = g.states[:g.numStates+1]
	g.cycleNum = g.cycleNum[:g.numStates+1]
	g.outDegree = g.outDegree[:g.numStates+1]
	g.outMatrix = g.outMatrix[:g.numStates+1]
	g.outThrowVal = g.outThrowVal[:g.numStates+1]

	g.findMaxStartStateUsable()
}

//------------------------------------------------------------------------------
// Search support
//------------------------------------------------------------------------------

// primePeriodBound returns an upper bound on the period of a prime pattern
// rooted at `start`.
//
// A prime pattern either stays on a single shift cycle, in which case it can
// use every active state on that cycle, or it visits several, in which case it
// has to miss at least one state on each cycle it touches.
func (g *primeGraph) primePeriodBound(start int) int {
	numActive := make([]int, g.numCycles)
	for i := start; i <= g.numStates; i++ {
		if start <= g.maxStartStateUsable[i] {
			numActive[g.cycleNum[i]]++
		}
	}

	cyclesActive := 0
	for _, n := range numActive {
		if n > 0 {
			cyclesActive++
		}
	}

	multicycle, onecycle := 0, 0
	for i, n := range numActive {
		if cyclesActive > 1 {
			multicycle += min(n, g.cyclePeriod[i]-1)
		}
		onecycle = max(onecycle, n)
	}
	return max(multicycle, onecycle)
}

// primePeriodBounds returns primePeriodBound(start) for every start state, in
// one pass over the graph rather than one scan per start state.
//
// Raising the start state only ever deactivates states, and each one leaves at
// the step after `maxStartStateUsable` says it can last be used, so the three
// quantities the bound is built from can all be carried forward.
func (g *primeGraph) primePeriodBounds() []int {
	// leaving[v] lists the states that are active at start state v but not at
	// v+1; a state can never outlast its own number, so all of them are >= v
	leaving := make([][]int, g.numStates+1)
	for i := 1; i <= g.numStates; i++ {
		if v := g.maxStartStateUsable[i]; v >= 1 {
			leaving[v] = append(leaving[v], i)
		}
	}

	numActive := make([]int, g.numCycles)
	for i := 1; i <= g.numStates; i++ {
		if g.maxStartStateUsable[i] >= 1 {
			numActive[g.cycleNum[i]]++
		}
	}

	// running totals of the three terms primePeriodBound combines
	sumMin, cyclesActive, maxActive := 0, 0, 0
	cyclesWith := make([]int, g.numStates+2) // how many cycles have each count
	for c, n := range numActive {
		sumMin += min(n, g.cyclePeriod[c]-1)
		if n > 0 {
			cyclesActive++
		}
		cyclesWith[n]++
		maxActive = max(maxActive, n)
	}

	bounds := make([]int, g.numStates+1)
	for start := 1; start <= g.numStates; start++ {
		bounds[start] = maxActive
		if cyclesActive > 1 {
			bounds[start] = max(bounds[start], sumMin)
		}

		for _, i := range leaving[start] {
			c := g.cycleNum[i]
			if numActive[c] <= g.cyclePeriod[c]-1 {
				sumMin--
			}
			cyclesWith[numActive[c]]--
			numActive[c]--
			cyclesWith[numActive[c]]++
			if numActive[c] == 0 {
				cyclesActive--
			}
			// counts only ever fall by one, so the largest does too
			if maxActive > 0 && cyclesWith[maxActive] == 0 {
				maxActive--
			}
		}
	}
	return bounds
}

// excludeStates returns, for each state, the states that a link throw out of it
// (tail) or into it (head) makes unreachable.
//
// A link throw is any throw other than the shift throws 0 and `height`. Leaving
// state i with one strands the states downstream of i on its shift cycle that
// end in an object, because they can only be entered by shifting from i.
// Symmetrically, arriving at state i strands the states upstream of i that
// start empty. The search uses this in marking mode to cut off branches that
// can no longer reach the requested period.
func (g *primeGraph) excludeStates() (tail, head [][]int) {
	tail = make([][]int, g.numStates+1)
	head = make([][]int, g.numStates+1)

	for i := 1; i <= g.numStates; i++ {
		s := g.downstream(g.states[i])
		for s.isBitSet(g.height - 1) {
			sn := g.statenum(s)
			if sn == 0 || sn == i {
				break
			}
			tail[i] = append(tail[i], sn)
			s = g.downstream(s)
		}

		s = g.upstream(g.states[i])
		for !s.isBitSet(0) {
			sn := g.statenum(s)
			if sn == 0 || sn == i {
				break
			}
			head[i] = append(head[i], sn)
			s = g.upstream(s)
		}
	}
	return tail, head
}

// stateString returns the "1"/"0" rendering of a state number, padded to the
// full width of the graph.
func (g *primeGraph) stateString(statenum int) string {
	b := make([]byte, g.height)
	for i := range b {
		b[i] = '0' + byte(g.states[statenum].Get(i))
	}
	return string(b)
}
