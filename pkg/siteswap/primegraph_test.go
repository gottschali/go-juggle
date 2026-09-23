package siteswap

import (
	"fmt"
	"slices"
	"testing"
)

var graphParams = []struct {
	props     int
	maxHeight Height
}{
	{1, 3}, {2, 3}, {2, 4}, {2, 5}, {2, 7}, {3, 4}, {3, 5},
	{3, 6}, {3, 7}, {4, 6}, {4, 7}, {4, 8}, {5, 7}, {5, 10},
}

func forEachGraph(t *testing.T, f func(t *testing.T, g *primeGraph)) {
	t.Helper()
	for _, p := range graphParams {
		t.Run(fmt.Sprintf("%d_%d", p.props, p.maxHeight), func(t *testing.T) {
			g, err := newPrimeGraph(p.props, p.maxHeight, nil)
			if err != nil {
				t.Fatalf("newPrimeGraph(%d, %d): %v", p.props, p.maxHeight, err)
			}
			f(t, g)
		})
	}
}

func TestPrimeGraphStates(t *testing.T) {
	forEachGraph(t, func(t *testing.T, g *primeGraph) {
		if want := choose(g.height, g.props); g.numStates != want {
			t.Errorf("numStates = %d, want C(%d,%d) = %d", g.numStates, g.height, g.props, want)
		}
		if got := g.states[1]; got != groundState(uint(g.props)) {
			t.Errorf("state 1 = %s, want the ground state %s", got, groundState(uint(g.props)))
		}
		if !slices.IsSorted(g.states[1 : g.numStates+1]) {
			t.Error("states are not in ascending order")
		}
		for i := 1; i <= g.numStates; i++ {
			if got := g.states[i].Props(); got != g.props {
				t.Fatalf("state %d (%s) holds %d objects, want %d",
					i, g.stateString(i), got, g.props)
			}
			if g.statenum(g.states[i]) != i {
				t.Fatalf("statenum(%s) = %d, want %d",
					g.stateString(i), g.statenum(g.states[i]), i)
			}
		}
	})
}

// TestPrimeGraphShiftOps checks the rotations that generate the shift cycles.
func TestPrimeGraphShiftOps(t *testing.T) {
	forEachGraph(t, func(t *testing.T, g *primeGraph) {
		for i := 1; i <= g.numStates; i++ {
			s := g.states[i]
			if got := g.downstream(g.upstream(s)); got != s {
				t.Fatalf("downstream(upstream(%s)) = %s", s, got)
			}
			// applying the rotation `height` times returns to the start
			r := s
			for range g.height {
				r = g.upstream(r)
			}
			if r != s {
				t.Fatalf("%d upstream steps from %s reached %s", g.height, s, r)
			}
			if got := g.upstream(s).Props(); got != g.props {
				t.Fatalf("upstream(%s) holds %d objects, want %d", s, got, g.props)
			}
		}
	})
}

// TestPrimeGraphShiftCycles checks the shift cycle partition against a direct
// enumeration of the rotation orbits.
func TestPrimeGraphShiftCycles(t *testing.T) {
	forEachGraph(t, func(t *testing.T, g *primeGraph) {
		// walk each orbit independently
		orbitOf := make(map[VanillaState]int)
		var periods []int
		for i := 1; i <= g.numStates; i++ {
			if _, ok := orbitOf[g.states[i]]; ok {
				continue
			}
			orbit := len(periods)
			period := 0
			for s := g.upstream(g.states[i]); ; s = g.upstream(s) {
				orbitOf[s] = orbit
				period++
				if s == g.states[i] {
					break
				}
			}
			periods = append(periods, period)
		}

		if len(periods) != g.numCycles {
			t.Fatalf("numCycles = %d, want %d", g.numCycles, len(periods))
		}
		short := 0
		for _, p := range periods {
			if p < g.height {
				short++
			}
		}
		if short != g.numShortCycles {
			t.Errorf("numShortCycles = %d, want %d", g.numShortCycles, short)
		}

		// the graph numbers cycles differently, so compare the partitions
		mapping := make(map[int]int)
		for i := 1; i <= g.numStates; i++ {
			mine, theirs := orbitOf[g.states[i]], g.cycleNum[i]
			if theirs < 0 || theirs >= g.numCycles {
				t.Fatalf("state %d has cycle number %d", i, theirs)
			}
			if prev, ok := mapping[mine]; ok {
				if prev != theirs {
					t.Fatalf("states of one orbit are in cycles %d and %d", prev, theirs)
				}
			} else {
				mapping[mine] = theirs
			}
			if got, want := g.cyclePeriod[theirs], periods[mine]; got != want {
				t.Fatalf("cycle of state %d has period %d, want %d", i, got, want)
			}
		}
	})
}

// TestPrimeGraphEdges cross-checks every edge against VanillaState.Transition,
// and checks the column ordering the search relies on.
func TestPrimeGraphEdges(t *testing.T) {
	forEachGraph(t, func(t *testing.T, g *primeGraph) {
		for i := 1; i <= g.numStates; i++ {
			from := g.states[i]
			seen := make(map[Height]bool)
			for col, to := range g.outMatrix[i] {
				v := g.outThrowVal[i][col]
				if v > Height(g.height) {
					t.Fatalf("state %d has a throw of %d, above the max of %d", i, v, g.height)
				}
				if seen[v] {
					t.Fatalf("state %d lists throw %d twice", i, v)
				}
				seen[v] = true
				if col > 0 && g.outThrowVal[i][col-1] <= v {
					t.Fatalf("state %d: throws are not in descending order: %v",
						i, g.outThrowVal[i])
				}

				next, err := from.Transition(v)
				if err != nil {
					t.Fatalf("state %s throw %d is in the graph but invalid: %v", from, v, err)
				}
				if next.(VanillaState) != g.states[to] {
					t.Fatalf("state %s throw %d leads to %s, graph says %s",
						from, v, next, g.states[to])
				}
			}

			// and no valid throw is missing
			for v := Height(0); v <= Height(g.height); v++ {
				if _, err := from.Transition(v); err != nil {
					continue
				}
				if !seen[v] {
					t.Fatalf("state %s is missing the valid throw %d", from, v)
				}
			}
			if g.outDegree[i] != len(g.outMatrix[i]) {
				t.Fatalf("state %d: outDegree %d but %d edges",
					i, g.outDegree[i], len(g.outMatrix[i]))
			}
		}
	})
}

// TestPrimeGraphMaxStartStateUsable checks the reachability table: a state is
// usable from a start state exactly when it still has a path back to it.
func TestPrimeGraphMaxStartStateUsable(t *testing.T) {
	forEachGraph(t, func(t *testing.T, g *primeGraph) {
		for i := 1; i <= g.numStates; i++ {
			// a state is never usable from a start state above it
			if g.maxStartStateUsable[i] > i {
				t.Fatalf("state %d is claimed usable from start state %d",
					i, g.maxStartStateUsable[i])
			}
		}

		// recompute the whole table the way jprime does, from scratch for
		// every start state
		for start := 1; start <= g.numStates; start++ {
			usable := make([]bool, g.numStates+1)
			for i := range usable {
				usable[i] = true
			}
			for i := 0; i < start; i++ {
				usable[i] = false
			}
			g.updateUsableStates(usable)
			for i := 1; i <= g.numStates; i++ {
				if want, got := usable[i], start <= g.maxStartStateUsable[i]; want != got {
					t.Fatalf("start %d, state %d: usable = %v, table says %v",
						start, i, want, got)
				}
			}
		}
	})
}

// TestPrimeGraphValidateFullGraph checks that nothing is dropped from a graph
// with no excluded throws, where every state lies on a cycle.
func TestPrimeGraphValidateFullGraph(t *testing.T) {
	forEachGraph(t, func(t *testing.T, g *primeGraph) {
		before := slices.Clone(g.states)
		g.validate()
		if !slices.Equal(before, g.states) {
			t.Errorf("validate() changed a full graph: %d states left of %d",
				g.numStates, len(before)-1)
		}
	})
}

// TestPrimeGraphValidateRestricted checks that removing throw values prunes the
// graph down to states that still lie on a cycle, and that validate is
// idempotent.
func TestPrimeGraphValidateRestricted(t *testing.T) {
	// only the shift throws remain, so nothing but the shift cycles survives
	exclude := make([]bool, 6)
	for v := 1; v < 5; v++ {
		exclude[v] = true
	}
	g, err := newPrimeGraph(3, 5, exclude)
	if err != nil {
		t.Fatalf("newPrimeGraph: %v", err)
	}
	g.validate()

	for i := 1; i <= g.numStates; i++ {
		if g.outDegree[i] == 0 {
			t.Fatalf("state %d survived validate() with no out-edges", i)
		}
	}
	states := slices.Clone(g.states)
	numStates := g.numStates
	g.validate()
	if g.numStates != numStates || !slices.Equal(states, g.states) {
		t.Errorf("validate() is not idempotent: %d states then %d", numStates, g.numStates)
	}
}

// TestPrimeGraphExcludeStates checks the property the marking search depends
// on: the stranded state numbers are strictly increasing and above the state
// they belong to. jprime asserts the same thing.
func TestPrimeGraphExcludeStates(t *testing.T) {
	forEachGraph(t, func(t *testing.T, g *primeGraph) {
		tail, head := g.excludeStates()
		for i := 1; i <= g.numStates; i++ {
			for name, list := range map[string][]int{"tail": tail[i], "head": head[i]} {
				prev := i
				for _, sn := range list {
					if sn <= prev {
						t.Fatalf("state %d %s exclusions are not increasing: %v",
							i, name, list)
					}
					prev = sn
				}
			}
			for _, sn := range tail[i] {
				if !g.states[sn].isBitSet(g.height - 1) {
					t.Fatalf("state %d tail excludes %s, which does not end full",
						i, g.stateString(sn))
				}
				if g.cycleNum[sn] != g.cycleNum[i] {
					t.Fatalf("state %d tail excludes %s from another shift cycle",
						i, g.stateString(sn))
				}
			}
			for _, sn := range head[i] {
				if g.states[sn].isBitSet(0) {
					t.Fatalf("state %d head excludes %s, which does not start empty",
						i, g.stateString(sn))
				}
				if g.cycleNum[sn] != g.cycleNum[i] {
					t.Fatalf("state %d head excludes %s from another shift cycle",
						i, g.stateString(sn))
				}
			}
		}
	})
}

// TestPrimeWorkerMarkingInit checks that the states the marking search rules
// out up front are genuinely unreachable from the start state.
//
// jprime asserts the stronger property that the two sets are equal. That holds
// in the regime the marking algorithm is selected for, but not everywhere, and
// only this direction matters for correctness: marking a reachable state would
// lose patterns, whereas missing an unreachable one only costs pruning.
func TestPrimeWorkerMarkingInit(t *testing.T) {
	forEachGraph(t, func(t *testing.T, g *primeGraph) {
		g.validate()
		w := newMarkingWorker(g)

		for start := 1; start <= g.numStates; start++ {
			w.startState = start
			w.initializeWorkingVariables()

			dead := 0
			for i := 1; i <= g.numStates; i++ {
				if w.used[i] != 1 {
					continue
				}
				if start <= g.maxStartStateUsable[i] {
					t.Fatalf("start %d: state %s is marked off but is reachable",
						start, g.stateString(i))
				}
				dead++
			}

			total := 0
			for _, d := range w.deadStates {
				total += d
			}
			if total != dead {
				t.Fatalf("start %d: %d dead states counted by cycle, %d marked",
					start, total, dead)
			}
		}
	})
}

// TestPrimeWorkerMarkUnmark checks that the marking the search does on the way
// down a branch is undone exactly on the way back up. The search relies on
// this: `used`, `deadStates` and `maxPossible` are all carried across millions
// of nodes and never rebuilt.
func TestPrimeWorkerMarkUnmark(t *testing.T) {
	forEachGraph(t, func(t *testing.T, g *primeGraph) {
		g.validate()
		w := newMarkingWorker(g)

		for _, start := range []int{1, 2, g.numStates / 2} {
			if start < 1 {
				continue
			}
			w.startState = start
			w.initializeWorkingVariables()
			w.maxPossible = g.primePeriodBound(start)

			used := slices.Clone(w.used)
			deadStates := slices.Clone(w.deadStates)
			maxPossible := w.maxPossible

			for i := 1; i <= g.numStates; i++ {
				w.markTail(i)
				w.unmarkTail(i)
				w.markHead(i)
				w.unmarkHead(i)

				if !slices.Equal(used, w.used) {
					t.Fatalf("start %d, state %d: marking changed used[]", start, i)
				}
				if !slices.Equal(deadStates, w.deadStates) {
					t.Fatalf("start %d, state %d: marking changed deadStates[]", start, i)
				}
				if maxPossible != w.maxPossible {
					t.Fatalf("start %d, state %d: maxPossible %d, want %d",
						start, i, w.maxPossible, maxPossible)
				}
			}
		}
	})
}

func newMarkingWorker(g *primeGraph) *primeWorker {
	w := &primeWorker{
		graph:      g,
		nMin:       1,
		nMax:       g.primePeriodBound(1),
		marking:    true,
		used:       make([]int, g.numStates+1),
		deadStates: make([]int, g.numCycles),
	}
	w.excludeTail, w.excludeHead = g.excludeStates()
	return w
}

// TestPrimePeriodBounds checks the one-pass table against the direct
// calculation it replaces, for every start state.
func TestPrimePeriodBounds(t *testing.T) {
	forEachGraph(t, func(t *testing.T, g *primeGraph) {
		bounds := g.primePeriodBounds()
		for start := 1; start <= g.numStates; start++ {
			if want := g.primePeriodBound(start); bounds[start] != want {
				t.Fatalf("start %d: bound %d, want %d", start, bounds[start], want)
			}
		}
	})
}
