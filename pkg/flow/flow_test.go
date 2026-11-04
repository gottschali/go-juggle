package flow

import (
	"math/rand/v2"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

// requireDualCertificate checks the potentials prove optimality: no
// residual arc between nodes the source reaches has negative reduced cost.
func requireDualCertificate(t *testing.T, g *Network, s int) {
	t.Helper()
	reached := make([]bool, g.Nodes())
	reached[s] = true
	stack := []int{s}
	for len(stack) > 0 {
		u := stack[len(stack)-1]
		stack = stack[:len(stack)-1]
		for a := g.head[u]; a >= 0; a = g.next[a] {
			if v := g.to[a]; g.cap[a] > 0 && !reached[v] {
				reached[v] = true
				stack = append(stack, v)
			}
		}
	}
	pot := g.Potentials()
	for a := range g.to {
		u, v := g.to[a^1], g.to[a]
		if g.cap[a] > 0 && reached[u] && reached[v] {
			require.GreaterOrEqual(t, g.cost[a]+pot[u]-pot[v], 0, "arc %d -> %d", u, v)
		}
	}
}

func permutations(n int, yield func([]int)) {
	p := make([]int, n)
	used := make([]bool, n)
	var rec func(i int)
	rec = func(i int) {
		if i == n {
			yield(p)
			return
		}
		for j := range n {
			if !used[j] {
				used[j] = true
				p[i] = j
				rec(i + 1)
				used[j] = false
			}
		}
	}
	rec(0)
}

// A maximum-weight assignment as a min-cost flow with negative costs,
// against brute force over every permutation.
func TestAssignmentMatchesBruteForce(t *testing.T) {
	r := rand.New(rand.NewPCG(3, 4))
	for range 50 {
		n := 1 + r.IntN(5)
		w := make([][]int, n)
		for i := range w {
			w[i] = make([]int, n)
			for j := range w[i] {
				w[i][j] = r.IntN(21) - 5
			}
		}
		best := -1 << 30
		permutations(n, func(p []int) {
			sum := 0
			for i, j := range p {
				sum += w[i][j]
			}
			best = max(best, sum)
		})

		g := New(2*n + 2)
		s, sink := 2*n, 2*n+1
		for i := range n {
			g.AddArc(s, i, 1, 0)
			g.AddArc(n+i, sink, 1, 0)
			for j := range n {
				g.AddArc(i, n+j, 1, -w[i][j])
			}
		}
		assert.Equal(t, n, must.OK(g.Solve(s, sink, Unbounded))(t))
		assert.Equal(t, best, -g.Cost(), "weights %v", w)
		requireDualCertificate(t, g, s)
	}
}

func TestMinCostMaxFlow(t *testing.T) {
	// Two routes from 0 to 3: via 1 (capacity 2, cost 1+1) and via 2
	// (capacity 3, cost 2+3). The detour 0 -> 1 -> 2 -> 3 (cost 4) would
	// beat the second route, but the first two units fill 0 -> 1.
	g := New(4)
	a01 := g.AddArc(0, 1, 2, 1)
	g.AddArc(1, 3, 2, 1)
	a02 := g.AddArc(0, 2, 3, 2)
	g.AddArc(2, 3, 3, 3)
	g.AddArc(1, 2, 1, 0)

	assert.Equal(t, 3, must.OK(g.Solve(0, 3, 3))(t))
	assert.Equal(t, 2*2+5, g.Cost())
	assert.Equal(t, 2, g.Flow(a01))
	assert.Equal(t, 1, g.Flow(a02))
	requireDualCertificate(t, g, 0)

	// Continuing to the maximum adds the remaining two units via 2.
	assert.Equal(t, 2, must.OK(g.Solve(0, 3, Unbounded))(t))
	assert.Equal(t, 4+3*5, g.Cost())
}

func TestNegativeCycle(t *testing.T) {
	g := New(3)
	g.AddArc(0, 1, 1, 1)
	g.AddArc(1, 2, 1, -3)
	g.AddArc(2, 1, 1, 1)
	_, err := g.Solve(0, 2, 1)
	require.ErrorIs(t, err, ErrNegativeCycle)
}
