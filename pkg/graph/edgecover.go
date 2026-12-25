package graph

import (
	"errors"
	"fmt"

	"github.com/gottschali/go-juggle/pkg/flow"
)

// Directed Chinese postman problem. A closed walk must balance each vertex.
// Duplicating a path adds one outgoing edge at its start and one incoming
// edge at its end. Route in(v)-out(v) units of surplus to deficit vertices
// at unit cost per edge. Integral min-cost flow gives the fewest duplicates.
// Hierholzer's algorithm then finds a circuit of length |E| + cost.
//
// An open walk from s to t becomes a circuit with one free edge t -> s.
// Model any such edge with a zero-cost hub of capacity one. If the flow
// bypasses the hub, the closed optimum is also optimal for an open walk.
//
// Both variants require strong connectivity after ignoring isolated
// vertices. State graphs satisfy this even though some other graphs admit an
// open cover without it.
//
// At most F = sum |in(v)-out(v)|/2 augmentations give O(F (E + V) log V)
// time.

// ErrNotStronglyConnected is why a graph has no edge cover: some of its nodes
// cannot get back to the others.
var ErrNotStronglyConnected = errors.New("graph is not strongly connected")

// EdgeCover is a walk through a graph that uses every edge at least once.
type EdgeCover[T comparable] struct {
	// Walk lists the nodes visited, len(Walk) = Length()+1. A closed walk
	// ends where it starts.
	Walk []T
	// Closed reports whether the walk returns to its start.
	Closed bool
	// Edges is the number of edges in the graph, the walk's lower bound.
	Edges int
}

// Length is the number of edges the walk takes.
func (c EdgeCover[T]) Length() int { return len(c.Walk) - 1 }

// Repeated is the number of steps beyond the graph's edges, 0 for an
// Eulerian walk.
func (c EdgeCover[T]) Repeated() int { return c.Length() - c.Edges }

// ShortestClosedEdgeCover finds a shortest closed walk from start that uses
// every edge of the graph at least once (see the theory above). It errors if
// the graph has no edges, start has none, or the graph is not strongly
// connected.
func (g *Graph[T]) ShortestClosedEdgeCover(start T) (EdgeCover[T], error) {
	s, ok := g.labels[start]
	if !ok {
		return EdgeCover[T]{}, fmt.Errorf("node %v not in graph", start)
	}
	return g.shortestEdgeCover(false, s)
}

// ShortestOpenEdgeCover finds a shortest walk that uses every edge of the
// graph at least once, starting and ending wherever is best. When a closed
// walk is as short as any open one, it returns a closed one.
func (g *Graph[T]) ShortestOpenEdgeCover() (EdgeCover[T], error) {
	return g.shortestEdgeCover(true, -1)
}

func (g *Graph[T]) shortestEdgeCover(open bool, start int) (EdgeCover[T], error) {
	n := g.currentLabel
	var from, to []int
	for u := range n {
		for _, t := range g.edges[u] {
			from = append(from, u)
			to = append(to, g.labels[t])
		}
	}
	m := len(from)
	if m == 0 {
		return EdgeCover[T]{}, errors.New("graph has no edges")
	}
	if start >= 0 && len(g.edges[start]) == 0 {
		return EdgeCover[T]{}, fmt.Errorf("node %v has no outgoing edges", g.inverseLabels[start])
	}
	if !stronglyConnected(n, from, to) {
		return EdgeCover[T]{}, ErrNotStronglyConnected
	}

	balance := make([]int, n) // in(v) - out(v)
	for e := range m {
		balance[from[e]]--
		balance[to[e]]++
	}

	// Flow network: graph nodes 0..n-1, source, sink, and for the open
	// variant the hub's two ends.
	src, sink := n, n+1
	f := flow.New(n + 4)
	edgeArc := make([]flow.Arc, m)
	for e := range m {
		edgeArc[e] = f.AddArc(from[e], to[e], flow.Unbounded, 1)
	}
	need := 0
	for v, b := range balance {
		switch {
		case b > 0:
			f.AddArc(src, v, b, 0)
			need += b
		case b < 0:
			f.AddArc(v, sink, -b, 0)
		}
	}
	var hubOut []flow.Arc
	if open {
		zIn, zOut := n+2, n+3
		f.AddArc(zIn, zOut, 1, 0)
		hubOut = make([]flow.Arc, n)
		for v := range n {
			f.AddArc(v, zIn, flow.Unbounded, 0)
			hubOut[v] = f.AddArc(zOut, v, flow.Unbounded, 0)
		}
	}
	got, err := f.Solve(src, sink, need)
	if err != nil {
		return EdgeCover[T]{}, err
	}
	if got != need {
		// Cannot happen in a strongly connected graph.
		return EdgeCover[T]{}, fmt.Errorf("could only balance %d of %d", got, need)
	}

	// The balanced multigraph: every edge once plus its extra copies.
	adj := make([][]int, n)
	for e := range m {
		for range 1 + f.Flow(edgeArc[e]) {
			adj[from[e]] = append(adj[from[e]], to[e])
		}
	}
	closed := true
	if open {
		start = -1
		for v := range n {
			if f.Flow(hubOut[v]) > 0 {
				start = v
				closed = false
			}
		}
		if start < 0 {
			start = from[0]
		}
	}

	walk := eulerWalk(adj, start)
	cover := EdgeCover[T]{Closed: closed, Edges: m, Walk: make([]T, len(walk))}
	for i, v := range walk {
		cover.Walk[i] = g.inverseLabels[v]
	}
	return cover, nil
}

// stronglyConnected reports whether every node with an edge reaches, and is
// reached from, every other.
func stronglyConnected(n int, from, to []int) bool {
	fwd := make([][]int, n)
	rev := make([][]int, n)
	for e := range from {
		fwd[from[e]] = append(fwd[from[e]], to[e])
		rev[to[e]] = append(rev[to[e]], from[e])
	}
	reaches := func(adj [][]int) []bool {
		seen := make([]bool, n)
		seen[from[0]] = true
		stack := []int{from[0]}
		for len(stack) > 0 {
			u := stack[len(stack)-1]
			stack = stack[:len(stack)-1]
			for _, v := range adj[u] {
				if !seen[v] {
					seen[v] = true
					stack = append(stack, v)
				}
			}
		}
		return seen
	}
	a, b := reaches(fwd), reaches(rev)
	for v := range n {
		hasEdge := len(fwd[v]) > 0 || len(rev[v]) > 0
		if hasEdge && (!a[v] || !b[v]) {
			return false
		}
	}
	return true
}

// eulerWalk returns an Eulerian walk from start using every edge in adj once
// (Hierholzer). adj must be connected and balanced, apart from start having
// one more out-edge than in-edges for an open walk.
func eulerWalk(adj [][]int, start int) []int {
	next := make([]int, len(adj))
	stack := []int{start}
	var walk []int
	for len(stack) > 0 {
		u := stack[len(stack)-1]
		if next[u] < len(adj[u]) {
			stack = append(stack, adj[u][next[u]])
			next[u]++
			continue
		}
		walk = append(walk, u)
		stack = stack[:len(stack)-1]
	}
	for i, j := 0, len(walk)-1; i < j; i, j = i+1, j-1 {
		walk[i], walk[j] = walk[j], walk[i]
	}
	return walk
}
