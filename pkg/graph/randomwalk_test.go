package graph

import (
	"math/rand"
	"testing"

	"github.com/gottschali/go-juggle/internal/must"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRandomWalkOpen(t *testing.T) {
	g := NewGraph[string]()
	g.AddEdge("a", "b", "c")
	g.AddEdge("b", "a")
	g.AddEdge("c", "a")
	for range 50 {
		walk := must.OK(g.RandomWalk("a", 7, false, rand.Float64))(t)
		require.Len(t, walk, 8)
		assert.Equal(t, "a", walk[0])
		for i := 1; i < len(walk); i++ {
			assert.Contains(t, g.Neighbors(walk[i-1]), walk[i])
		}
	}
	_, err := g.RandomWalk("zz", 3, false, rand.Float64)
	require.ErrorIs(t, err, ErrNoWalk)
	_, err = g.RandomWalk("a", 0, false, rand.Float64)
	require.Error(t, err)

	dead := NewGraph[string]()
	dead.AddEdge("a", "b")
	_, err = dead.RandomWalk("a", 3, false, rand.Float64)
	require.ErrorIs(t, err, ErrNoWalk)
}

// A closed walk always gets back, in exactly the steps asked, even through a
// graph where a random edge each time would often fail to.
func TestRandomWalkClosedReturns(t *testing.T) {
	g := NewGraph[string]()
	// a long way round (a b c d a) and a loop at a; b can also run off to a dead end
	g.AddEdge("a", "a", "b")
	g.AddEdge("b", "c", "dead")
	g.AddEdge("c", "d")
	g.AddEdge("d", "a")
	for steps := 1; steps <= 12; steps++ {
		for range 30 {
			walk, err := g.RandomWalk("a", steps, true, rand.Float64)
			require.NoError(t, err)
			require.Len(t, walk, steps+1)
			assert.Equal(t, "a", walk[0])
			assert.Equal(t, "a", walk[steps])
			assert.NotContains(t, walk, "dead")
		}
	}
	// a 3-cycle comes back after 3 steps, not 4
	g2 := NewGraph[string]()
	g2.AddEdge("a", "b")
	g2.AddEdge("b", "c")
	g2.AddEdge("c", "a")
	_, err := g2.RandomWalk("a", 4, true, rand.Float64)
	require.ErrorIs(t, err, ErrNoWalk)
	_, err = g2.RandomWalk("a", 3, true, rand.Float64)
	require.NoError(t, err)
}

// Each closed walk is equally likely: from a, in 4 steps, a->a->a->a->a,
// a->a->b->a... counted by hand below.
func TestRandomWalkClosedIsUniform(t *testing.T) {
	g := NewGraph[string]()
	g.AddEdge("a", "a", "b")
	g.AddEdge("b", "a", "b")
	const steps, trials = 3, 40000
	// Closed walks of 3 steps from a over this complete graph on {a, b} with
	// loops: a x y a, with x, y free, so 4 of them.
	counts := map[string]int{}
	for range trials {
		walk, err := g.RandomWalk("a", steps, true, rand.Float64)
		require.NoError(t, err)
		counts[walk[1]+walk[2]]++
	}
	require.Len(t, counts, 4)
	for k, c := range counts {
		assert.InDelta(t, trials/4, c, trials/4*0.08, "walk a%sa", k)
	}
}

// Counts that would overflow a float64 if kept unscaled.
func TestRandomWalkClosedLong(t *testing.T) {
	g := NewGraph[int]()
	const n = 40
	for v := range n {
		for w := range n {
			g.AddEdge(v, w)
		}
	}
	walk, err := g.RandomWalk(0, 400, true, rand.Float64)
	require.NoError(t, err)
	assert.Len(t, walk, 401)
	assert.Equal(t, 0, walk[400])
}

func TestRandomExcursion(t *testing.T) {
	g := NewGraph[string]()
	g.AddEdge("a", "a", "b")
	g.AddEdge("b", "a", "c")
	g.AddEdge("c", "b")
	lengths := map[int]bool{}
	for range 300 {
		walk := must.OK(g.RandomExcursion("a", 500, rand.Float64))(t)
		assert.Equal(t, "a", walk[0])
		assert.Equal(t, "a", walk[len(walk)-1])
		assert.NotContains(t, walk[1:len(walk)-1], "a", "stops the first time it is back")
		lengths[len(walk)-1] = true
	}
	assert.Greater(t, len(lengths), 2, "how long it takes is up to chance")
}

func TestRandomExcursionGivesUp(t *testing.T) {
	g := NewGraph[string]()
	g.AddEdge("a", "b")
	g.AddEdge("b", "b")
	_, err := g.RandomExcursion("a", 20, rand.Float64) // never gets back
	require.ErrorIs(t, err, ErrNoWalk)
	_, err = g.RandomExcursion("zz", 20, rand.Float64)
	require.ErrorIs(t, err, ErrNoWalk)
	dead := NewGraph[string]()
	dead.AddEdge("a", "b")
	_, err = dead.RandomExcursion("a", 20, rand.Float64)
	require.ErrorIs(t, err, ErrNoWalk)
}
