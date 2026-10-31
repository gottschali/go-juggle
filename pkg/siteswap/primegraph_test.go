package siteswap

import (
	"fmt"
	"slices"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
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
			g := must.OK(newPrimeGraph(p.props, p.maxHeight, nil))(t, "newPrimeGraph(%d, %d)", p.props, p.maxHeight)
			f(t, g)
		})
	}
}

func TestPrimeGraphStates(t *testing.T) {
	forEachGraph(t, func(t *testing.T, g *primeGraph) {
		want := choose(g.height, g.props)
		assert.Equal(t, want, g.numStates, "numStates = %d, want C(%d,%d) = %d", g.numStates, g.height, g.props, want)
		got := g.states[1]
		assert.Equal(t, groundState(uint(g.props)), got)
		assert.True(t, slices.IsSorted(g.states[1:g.numStates+1]), "states are not in ascending order")
		for i := 1; i <= g.numStates; i++ {
			got := g.states[i].Props()
			require.Equal(t, g.props, got, "state %d (%s) holds %d objects, want %d", i, g.stateString(i), got, g.props)
			require.Equal(t, i, g.statenum(g.states[i]), "statenum(%s) = %d, want %d", g.stateString(i), g.statenum(g.states[i]), i)
		}
	})
}

// TestPrimeGraphShiftOps checks the rotations that generate the shift cycles.
func TestPrimeGraphShiftOps(t *testing.T) {
	forEachGraph(t, func(t *testing.T, g *primeGraph) {
		for i := 1; i <= g.numStates; i++ {
			s := g.states[i]
			got := g.downstream(g.upstream(s))
			require.Equal(t, s, got)
			// applying the rotation `height` times returns to the start
			r := s
			for range g.height {
				r = g.upstream(r)
			}
			require.Equal(t, s, r, "%d upstream steps from %s reached %s", g.height, s, r)
			gotProps := g.upstream(s).Props()
			require.Equal(t, g.props, gotProps)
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

		require.Len(t, periods, g.numCycles)
		short := 0
		for _, p := range periods {
			if p < g.height {
				short++
			}
		}
		assert.Equal(t, g.numShortCycles, short)

		// the graph numbers cycles differently, so compare the partitions
		mapping := make(map[int]int)
		for i := 1; i <= g.numStates; i++ {
			mine, theirs := orbitOf[g.states[i]], g.cycleNum[i]
			require.GreaterOrEqual(t, theirs, 0)
			require.Less(t, theirs, g.numCycles)
			if prev, ok := mapping[mine]; ok {
				require.Equal(t, theirs, prev)
			} else {
				mapping[mine] = theirs
			}
			got, want := g.cyclePeriod[theirs], periods[mine]
			require.Equal(t, want, got, "cycle of state %d has period %d, want %d", i, got, want)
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
				require.LessOrEqual(t, v, Height(g.height))
				if seen[v] {
					t.Fatalf("state %d lists throw %d twice", i, v)
				}
				seen[v] = true
				if col > 0 && g.outThrowVal[i][col-1] <= v {
					t.Fatalf("state %d: throws are not in descending order: %v",
						i, g.outThrowVal[i])
				}

				next := must.OK(from.Transition(v))(t, "state %s throw %d is in the graph but invalid", from, v)
				require.Equal(t, g.states[to], next.(VanillaState), "state %s throw %d leads to %s, graph says %s", from, v, next, g.states[to])
			}

			// and no valid throw is missing
			for v := Height(0); v <= Height(g.height); v++ {
				if _, err := from.Transition(v); err != nil {
					continue
				}
				require.True(t, seen[v], "state %s is missing the valid throw %d", from, v)
			}
			require.Equal(t, len(g.outMatrix[i]), g.outDegree[i])
		}
	})
}

// TestPrimeGraphMaxStartStateUsable checks the reachability table: a state is
// usable from a start state exactly when it still has a path back to it.
func TestPrimeGraphMaxStartStateUsable(t *testing.T) {
	forEachGraph(t, func(t *testing.T, g *primeGraph) {
		for i := 1; i <= g.numStates; i++ {
			// a state is never usable from a start state above it
			require.LessOrEqual(t, g.maxStartStateUsable[i], i)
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
				want, got := usable[i], start <= g.maxStartStateUsable[i]
				require.Equal(t, want, got, "start %d, state %d: usable = %v, table says %v", start, i, want, got)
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
		assert.Equal(t, g.states, before, "validate() changed a full graph: %d states left of %d", g.numStates, len(before)-1)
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
	g := must.OK(newPrimeGraph(3, 5, exclude))(t, "newPrimeGraph")
	g.validate()

	for i := 1; i <= g.numStates; i++ {
		require.NotEqual(t, 0, g.outDegree[i])
	}
	states := slices.Clone(g.states)
	numStates := g.numStates
	g.validate()
	assert.Equal(t, numStates, g.numStates)
	assert.Equal(t, g.states, states, "validate() is not idempotent: %d states then %d", numStates, g.numStates)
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
					require.Greater(t, sn, prev, "state %d %s exclusions are not increasing: %v", i, name, list)
					prev = sn
				}
			}
			for _, sn := range tail[i] {
				require.True(t, g.states[sn].isBitSet(g.height-1), "state %d tail excludes %s, which does not end full", i, g.stateString(sn))
				require.Equal(t, g.cycleNum[i], g.cycleNum[sn], "state %d tail excludes %s from another shift cycle", i, g.stateString(sn))
			}
			for _, sn := range head[i] {
				require.False(t, g.states[sn].isBitSet(0), "state %d head excludes %s, which does not start empty", i, g.stateString(sn))
				require.Equal(t, g.cycleNum[i], g.cycleNum[sn], "state %d head excludes %s from another shift cycle", i, g.stateString(sn))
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
				require.Greater(t, start, g.maxStartStateUsable[i], "start %d: state %s is marked off but is reachable", start, g.stateString(i))
				dead++
			}

			total := 0
			for _, d := range w.deadStates {
				total += d
			}
			require.Equal(t, dead, total, "start %d: %d dead states counted by cycle, %d marked", start, total, dead)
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

				require.Equal(t, w.used, used, "start %d, state %d: marking changed used[]", start, i)
				require.Equal(t, w.deadStates, deadStates, "start %d, state %d: marking changed deadStates[]", start, i)
				require.Equal(t, w.maxPossible, maxPossible, "start %d, state %d: maxPossible %d, want %d", start, i, w.maxPossible, maxPossible)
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
			want := g.primePeriodBound(start)
			require.Equal(t, want, bounds[start])
		}
	})
}
