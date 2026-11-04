// Package flow solves minimum-cost flow problems on directed networks with
// integer capacities and costs.
//
// The algorithm is successive shortest paths: starting from zero flow, it
// repeatedly sends flow along a cheapest source-to-sink path of the residual
// network, as much as that path's tightest arc allows. Each path is found by
// Dijkstra on reduced costs c(u,v) + π(u) - π(v), where the node potentials π
// (Johnson's trick) keep every residual arc non-negative; after each search π
// becomes the shortest distance, which preserves that. Negative arc costs are
// allowed: one Bellman-Ford pass sets the first potentials, and fails if the
// source reaches a negative cycle.
//
// The flow is integral, and after k paths it is a cheapest flow of its
// value, so stopping at any limit gives a min-cost flow of that size; with
// no limit it is a min-cost maximum flow. Running time is
// O(P (A + N) log N) for P augmenting paths, A arcs and N nodes, plus
// O(N A) for Bellman-Ford when some cost is negative. P is at most the flow
// value, and usually far less when capacities are large.
//
// The potentials are the LP dual: when Solve returns, every residual arc
// between nodes the source still reaches has c(u,v) + π(u) - π(v) >= 0, which
// certifies the cost as optimal.
package flow

import (
	"container/heap"
	"errors"
	"math"
)

// Unbounded is a capacity no flow reaches, for arcs without a limit.
const Unbounded = math.MaxInt / 4

// ErrNegativeCycle is returned when the source reaches a cycle of negative
// cost, along which the cost could be lowered without bound.
var ErrNegativeCycle = errors.New("flow: negative-cost cycle reachable from the source")

// Arc identifies an arc added with AddArc.
type Arc int

// Network is a flow network on nodes 0..n-1. Arc a and its residual
// reverse are stored at 2a and 2a+1.
type Network struct {
	head []int
	to   []int
	cap  []int
	cost []int
	next []int
	orig []int
	pot  []int
}

// New returns an empty network on n nodes.
func New(n int) *Network {
	head := make([]int, n)
	for i := range head {
		head[i] = -1
	}
	return &Network{head: head}
}

// Nodes is the number of nodes.
func (g *Network) Nodes() int { return len(g.head) }

// AddNode adds a node and returns it.
func (g *Network) AddNode() int {
	g.head = append(g.head, -1)
	return len(g.head) - 1
}

// AddArc adds an arc from u to v that carries up to capacity units at cost
// per unit.
func (g *Network) AddArc(u, v, capacity, cost int) Arc {
	id := len(g.to)
	g.to = append(g.to, v, u)
	g.cap = append(g.cap, capacity, 0)
	g.cost = append(g.cost, cost, -cost)
	g.next = append(g.next, g.head[u], g.head[v])
	g.orig = append(g.orig, capacity, 0)
	g.head[u] = id
	g.head[v] = id + 1
	return Arc(id / 2)
}

// Flow is the flow on arc a.
func (g *Network) Flow(a Arc) int { return g.orig[2*a] - g.cap[2*a] }

// Cost is the total cost of the current flow.
func (g *Network) Cost() int {
	total := 0
	for i := 0; i < len(g.to); i += 2 {
		total += (g.orig[i] - g.cap[i]) * g.cost[i]
	}
	return total
}

// Potentials returns the node potentials (the dual solution) of the last
// Solve; see the package comment.
func (g *Network) Potentials() []int { return g.pot }

// Solve sends up to limit units from s to t at minimum cost, on top of any
// flow already sent, and returns the units sent by this call. Pass
// Unbounded as the limit for a min-cost maximum flow.
func (g *Network) Solve(s, t, limit int) (int, error) {
	n := len(g.head)
	pot, err := g.initialPotentials(s)
	if err != nil {
		return 0, err
	}
	g.pot = pot
	dist := make([]int, n)
	prev := make([]int, n)
	sent := 0
	for sent < limit {
		for i := range dist {
			dist[i] = math.MaxInt
			prev[i] = -1
		}
		dist[s] = 0
		pq := &queue{{node: s}}
		for pq.Len() > 0 {
			it := heap.Pop(pq).(item)
			u := it.node
			if it.dist > dist[u] {
				continue
			}
			for a := g.head[u]; a >= 0; a = g.next[a] {
				if g.cap[a] == 0 {
					continue
				}
				v := g.to[a]
				if d := dist[u] + g.cost[a] + pot[u] - pot[v]; d < dist[v] {
					dist[v] = d
					prev[v] = a
					heap.Push(pq, item{node: v, dist: d})
				}
			}
		}
		if dist[t] == math.MaxInt {
			break
		}
		// A node the source does not reach now never becomes reachable:
		// augmenting only adds arcs between reached nodes.
		for v := range n {
			if dist[v] != math.MaxInt {
				pot[v] += dist[v]
			}
		}
		push := limit - sent
		for v := t; v != s; v = g.to[prev[v]^1] {
			push = min(push, g.cap[prev[v]])
		}
		for v := t; v != s; v = g.to[prev[v]^1] {
			g.cap[prev[v]] -= push
			g.cap[prev[v]^1] += push
		}
		sent += push
	}
	return sent, nil
}

// initialPotentials makes every residual arc's reduced cost non-negative:
// zero if all are already, else shortest distances from s (Bellman-Ford).
func (g *Network) initialPotentials(s int) ([]int, error) {
	n := len(g.head)
	pot := make([]int, n)
	negative := false
	for a := range g.to {
		if g.cap[a] > 0 && g.cost[a] < 0 {
			negative = true
			break
		}
	}
	if !negative {
		return pot, nil
	}
	for i := range pot {
		pot[i] = math.MaxInt
	}
	pot[s] = 0
	for round := 0; ; round++ {
		changed := false
		for u := range n {
			if pot[u] == math.MaxInt {
				continue
			}
			for a := g.head[u]; a >= 0; a = g.next[a] {
				if v := g.to[a]; g.cap[a] > 0 && pot[u]+g.cost[a] < pot[v] {
					pot[v] = pot[u] + g.cost[a]
					changed = true
				}
			}
		}
		if !changed {
			break
		}
		if round == n {
			return nil, ErrNegativeCycle
		}
	}
	for i := range pot {
		if pot[i] == math.MaxInt {
			pot[i] = 0
		}
	}
	return pot, nil
}

type item struct{ node, dist int }

type queue []item

func (q queue) Len() int           { return len(q) }
func (q queue) Less(i, j int) bool { return q[i].dist < q[j].dist }
func (q queue) Swap(i, j int)      { q[i], q[j] = q[j], q[i] }
func (q *queue) Push(x any)        { *q = append(*q, x.(item)) }
func (q *queue) Pop() any {
	old := *q
	it := old[len(old)-1]
	*q = old[:len(old)-1]
	return it
}
