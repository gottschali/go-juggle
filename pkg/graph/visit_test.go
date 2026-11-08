package graph

import (
	"fmt"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

// cycleGraph is the directed cycle 0 -> 1 -> ... -> n-1 -> 0.
func cycleGraph(n int) *Graph[int] {
	g := NewGraph[int]()
	for i := range n {
		g.AddEdge(i, (i+1)%n)
	}
	return g
}

func TestShortestCycleVisiting(t *testing.T) {
	t.Run("takes the shortest order around the graph", func(t *testing.T) {
		g := NewGraph[string]()
		g.AddEdge("A", "B")
		g.AddEdge("B", "C")
		g.AddEdge("C", "A")
		g.AddEdge("B", "A")
		// Visiting A and B needs only the two-edge cycle, not C.
		assert.Equal(t, []string{"A", "B", "A"}, must.OK(g.ShortestCycleVisiting([]string{"A", "B"}))(t))
	})

	t.Run("starts at the first node given", func(t *testing.T) {
		walk := must.OK(cycleGraph(5).ShortestCycleVisiting([]int{3, 1}))(t)
		assert.Equal(t, []int{3, 4, 0, 1, 2, 3}, walk)
	})

	t.Run("one node needs no edges", func(t *testing.T) {
		assert.Equal(t, []int{2}, must.OK(cycleGraph(5).ShortestCycleVisiting([]int{2}))(t))
	})

	t.Run("the same node twice needs none either", func(t *testing.T) {
		assert.Equal(t, []int{2}, must.OK(cycleGraph(5).ShortestCycleVisiting([]int{2, 2}))(t))
	})

	t.Run("errors", func(t *testing.T) {
		g := NewGraph[string]()
		g.AddEdge("A", "B")
		g.AddNode("C")
		_, err := g.ShortestCycleVisiting(nil)
		require.Error(t, err, "nothing to visit")
		_, err = g.ShortestCycleVisiting([]string{"A", "Z"})
		require.Error(t, err, "not in the graph")
		_, err = g.ShortestCycleVisiting([]string{"A", "B"})
		require.Error(t, err, "B does not reach A")
		_, err = g.ShortestCycleVisiting([]string{"A", "C"})
		require.Error(t, err, "C has no edges")
	})
}

func TestShortestCycleVisitingAny(t *testing.T) {
	t.Run("visits the group's nearest node", func(t *testing.T) {
		// From 0 the cycle has to come back round anyway, so the second group's
		// choice does not change the length, but a group holding 0 costs nothing.
		visit := must.OK(cycleGraph(6).ShortestCycleVisitingAny([][]int{{0}, {3, 0}}))(t)
		assert.Equal(t, []int{0}, visit.Walk)
		assert.Equal(t, []VisitStop{{Group: 0, Index: 0}, {Group: 1, Index: 0}}, visit.Stops)
	})

	t.Run("every group gets a stop, in the order of the walk", func(t *testing.T) {
		visit := must.OK(cycleGraph(6).ShortestCycleVisitingAny([][]int{{4}, {1, 2}, {5}}))(t)
		assert.Equal(t, []int{4, 5, 0, 1, 2, 3, 4}, visit.Walk)
		assert.Equal(t, []VisitStop{
			{Group: 0, Index: 0}, {Group: 2, Index: 1}, {Group: 1, Index: 3},
		}, visit.Stops)
	})

	t.Run("finds what greedy would miss", func(t *testing.T) {
		// From s, a is nearest; but a is a long way from b, and b close to a.
		g := NewGraph[string]()
		g.AddEdge("s", "a")
		g.AddEdge("s", "x")
		g.AddEdge("x", "b")
		g.AddEdge("b", "a")
		g.AddEdge("a", "s")
		g.AddEdge("a", "y")
		g.AddEdge("y", "z")
		g.AddEdge("z", "b")
		walk := must.OK(g.ShortestCycleVisiting([]string{"s", "a", "b"}))(t)
		assert.Equal(t, []string{"s", "x", "b", "a", "s"}, walk)
	})

	t.Run("an empty group is an error", func(t *testing.T) {
		_, err := cycleGraph(3).ShortestCycleVisitingAny([][]int{{0}, {}})
		require.Error(t, err)
	})

	t.Run("a search over the limits is refused, not run", func(t *testing.T) {
		g := cycleGraph(40)
		nodes := make([]int, 19)
		for i := range nodes {
			nodes[i] = i
		}
		_, err := g.ShortestCycleVisiting(nodes)
		require.ErrorIs(t, err, ErrTooManyToVisit)
		walk := must.OK(g.ShortestCycleVisiting(nodes[:18]))(t)
		assert.Len(t, walk, 41)
	})
}

func TestShortestPathVisiting(t *testing.T) {
	t.Run("goes one way, from the first to the last", func(t *testing.T) {
		assert.Equal(t, []int{3, 4, 0, 1}, must.OK(cycleGraph(5).ShortestPathVisiting([]int{3, 1}))(t))
	})

	t.Run("visits the others on the way, in the best order", func(t *testing.T) {
		g := cycleGraph(5)
		g.AddEdge(0, 3)
		// From 0 to 1 by way of 3 and 2: round through 3 first.
		walk := must.OK(g.ShortestPathVisiting([]int{0, 2, 3, 1}))(t)
		assert.Equal(t, []int{0, 1, 2, 3, 4, 0, 1}, walk)
		walk = must.OK(g.ShortestPathVisiting([]int{0, 3, 1}))(t)
		assert.Equal(t, []int{0, 3, 4, 0, 1}, walk)
	})

	t.Run("one node needs no edges", func(t *testing.T) {
		assert.Equal(t, []int{2}, must.OK(cycleGraph(5).ShortestPathVisiting([]int{2}))(t))
	})

	t.Run("ends in the last group, at its nearest node", func(t *testing.T) {
		visit := must.OK(cycleGraph(6).ShortestPathVisitingAny([][]int{{0}, {4, 2}}))(t)
		assert.Equal(t, []int{0, 1, 2}, visit.Walk)
		assert.Equal(t, []VisitStop{{Group: 0, Index: 0}, {Group: 1, Index: 2}}, visit.Stops)
	})

	t.Run("one way can work where a round trip cannot", func(t *testing.T) {
		g := NewGraph[string]()
		g.AddEdge("A", "B")
		walk := must.OK(g.ShortestPathVisiting([]string{"A", "B"}))(t)
		assert.Equal(t, []string{"A", "B"}, walk)
		_, err := g.ShortestPathVisiting([]string{"B", "A"})
		require.Error(t, err)
	})
}

// A big, dense state-graph-like cut: the limits are meant to stay usable.
func BenchmarkShortestCycleVisiting(b *testing.B) {
	for _, n := range []int{8, 14, 18} {
		b.Run(fmt.Sprint(n), func(b *testing.B) {
			g := NewGraph[int]()
			const size = 2000
			for i := range size {
				g.AddEdge(i, (i+1)%size, (i*7+3)%size, (i*13+5)%size)
			}
			nodes := make([]int, n)
			for i := range nodes {
				nodes[i] = (i*97 + 11) % size
			}
			for b.Loop() {
				if _, err := g.ShortestCycleVisiting(nodes); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}
