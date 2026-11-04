package siteswap

import (
	"math/rand/v2"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

type testEdge struct{ from, to int }

func graphOf(edges []testEdge) *Graph[int] {
	g := NewGraph[int]()
	for _, e := range edges {
		g.AddEdge(e.from, e.to)
	}
	return g
}

// requireCovers checks that the walk follows edges of the graph and uses
// each of them (counting parallel edges separately) at least once.
func requireCovers(t *testing.T, edges []testEdge, c EdgeCover[int]) {
	t.Helper()
	require.NotEmpty(t, c.Walk)
	unused := make(map[testEdge]int)
	for _, e := range edges {
		unused[e]++
	}
	available := make(map[testEdge]bool)
	for _, e := range edges {
		available[e] = true
	}
	for i := 1; i < len(c.Walk); i++ {
		e := testEdge{c.Walk[i-1], c.Walk[i]}
		require.True(t, available[e], "walk %v takes %v, not an edge", c.Walk, e)
		if unused[e] > 0 {
			unused[e]--
		}
	}
	for e, k := range unused {
		assert.Zero(t, k, "walk %v misses %v", c.Walk, e)
	}
	if c.Closed {
		assert.Equal(t, c.Walk[0], c.Walk[len(c.Walk)-1])
	}
	assert.Equal(t, len(edges), c.Edges)
}

// bruteForceCover is the length of a shortest covering walk by breadth-first
// search over (node, edges used so far); closed walks must end at start.
// start < 0 means any start and any end.
func bruteForceCover(nodes int, edges []testEdge, start int) int {
	type state struct{ node, used int }
	full := 1<<len(edges) - 1
	var frontier []state
	seen := make(map[state]bool)
	for v := range nodes {
		if start < 0 || v == start {
			s := state{v, 0}
			frontier = append(frontier, s)
			seen[s] = true
		}
	}
	for steps := 0; len(frontier) > 0; steps++ {
		var next []state
		for _, s := range frontier {
			if s.used == full && (start < 0 || s.node == start) {
				return steps
			}
			for i, e := range edges {
				if e.from == s.node {
					n := state{e.to, s.used | 1<<i}
					if !seen[n] {
						seen[n] = true
						next = append(next, n)
					}
				}
			}
		}
		frontier = next
	}
	return -1
}

// randomStronglyConnected makes a graph on n nodes with a Hamiltonian cycle
// (so it is strongly connected) plus extra random edges, self-loops and
// parallel edges allowed.
func randomStronglyConnected(r *rand.Rand, n, extra int) []testEdge {
	perm := r.Perm(n)
	var edges []testEdge
	for i := range n {
		edges = append(edges, testEdge{perm[i], perm[(i+1)%n]})
	}
	for range extra {
		edges = append(edges, testEdge{r.IntN(n), r.IntN(n)})
	}
	return edges
}

func TestShortestEdgeCoverMatchesBruteForce(t *testing.T) {
	r := rand.New(rand.NewPCG(1, 2))
	for range 100 {
		n := 1 + r.IntN(5)
		edges := randomStronglyConnected(r, n, r.IntN(8))
		g := graphOf(edges)

		closed := must.OK(g.ShortestClosedEdgeCover(edges[0].from))(t)
		requireCovers(t, edges, closed)
		assert.True(t, closed.Closed)
		assert.Equal(t, edges[0].from, closed.Walk[0])
		assert.Equal(t, closed.Walk[0], closed.Walk[len(closed.Walk)-1])
		assert.Equal(t, bruteForceCover(n, edges, edges[0].from), closed.Length(), "closed cover of %v", edges)

		open := must.OK(g.ShortestOpenEdgeCover())(t)
		requireCovers(t, edges, open)
		assert.Equal(t, bruteForceCover(n, edges, -1), open.Length(), "open cover of %v", edges)
		if !open.Closed {
			assert.NotEqual(t, open.Walk[0], open.Walk[len(open.Walk)-1])
		}
	}
}

func TestShortestEdgeCoverErrors(t *testing.T) {
	_, err := NewGraph[int]().ShortestOpenEdgeCover()
	require.Error(t, err)

	g := graphOf([]testEdge{{0, 1}, {1, 2}})
	_, err = g.ShortestOpenEdgeCover()
	require.ErrorContains(t, err, "strongly connected")
	_, err = g.ShortestClosedEdgeCover(7)
	require.ErrorContains(t, err, "not in graph")
	_, err = g.ShortestClosedEdgeCover(2)
	require.ErrorContains(t, err, "no outgoing edges")
}

func TestStateGraphEdgeCover(t *testing.T) {
	for _, tc := range []struct {
		props, height int
		eulerian      bool
	}{
		{1, 2, true},
		{3, 3, true},
		{2, 4, false},
		{3, 5, false},
	} {
		g := NewFullGraph(tc.props, Height(tc.height), 1)
		ground := strings.Repeat("1", tc.props)
		c := must.OK(g.ShortestClosedEdgeCover(ground))(t)
		assert.Equal(t, tc.eulerian, c.Repeated() == 0, "b=%d h=%d repeats %d", tc.props, tc.height, c.Repeated())

		// The closed walk's throws are a siteswap through every transition.
		throws := must.OK(WalkThrows(c.Walk))(t)
		require.Len(t, throws, c.Length())
		ss := must.OK(NewVanilla(strings.Join(throws, "")))(t)
		assert.Equal(t, tc.props, ss.Props())

		open := must.OK(g.ShortestOpenEdgeCover())(t)
		assert.LessOrEqual(t, open.Length(), c.Length())
		assert.GreaterOrEqual(t, open.Length(), c.Edges)

		if c.Edges <= 14 {
			var edges []testEdge
			for u, targets := range g.g.edges {
				for _, v := range targets {
					edges = append(edges, testEdge{u, g.g.labels[v]})
				}
			}
			n := len(g.Nodes())
			assert.Equal(t, bruteForceCover(n, edges, g.g.labels[ground]), c.Length(), "b=%d h=%d closed", tc.props, tc.height)
			assert.Equal(t, bruteForceCover(n, edges, -1), open.Length(), "b=%d h=%d open", tc.props, tc.height)
		}
	}
}
