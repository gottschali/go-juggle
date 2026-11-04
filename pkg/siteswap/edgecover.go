package siteswap

import (
	"container/heap"
	"errors"
	"fmt"
	"math"
	"strings"
)

// Shortest edge cover: the directed Chinese Postman Problem.
//
// A walk that uses every edge of a directed graph at least once has at least
// |E| steps, and exactly |E| when it is an Eulerian circuit (closed) or trail
// (open). That needs every node balanced: out(v) = in(v) for a circuit, or
// all balanced except a start with one more out-edge and an end with one more
// in-edge for a trail.
//
// When the graph is not balanced, the walk must repeat edges. Repeating the
// edges of a path u ~> v adds one out-edge at u and one in-edge at v and
// leaves the inner nodes balanced. So pick a multiset of extra edge copies x_e
// that balances every node:
//
//	for every v:  in(v) - out(v) = sum_{e out of v} x_e - sum_{e into v} x_e
//
// and minimise sum x_e. A node with in(v) > out(v) has to supply in(v)-out(v)
// extra out-edges and a node with out(v) > in(v) has to absorb out(v)-in(v)
// extra in-edges: that is a min-cost flow from the surplus nodes to the
// deficit nodes, every edge of the graph an arc of unbounded capacity and
// cost 1. In a strongly connected graph the balanced multigraph is connected,
// so it has an Eulerian circuit (Hierholzer), which is a shortest closed
// cover of length |E| + cost. The flow is integral, so this is exact, not an
// approximation.
//
// The open variant (start and end anywhere) is the same problem with one
// free edge allowed: an open cover from s to t plus a free edge t -> s is a
// closed cover. The flow network gets a hub Z_in -> Z_out of capacity 1 and
// cost 0, reachable from every node and reaching every node at cost 0. If the
// optimal flow uses the hub, from t into Z_in and from Z_out to s, the
// balanced multigraph has an Eulerian trail from s to t; if it does not, the
// closed cover is also a shortest open one.
//
// Both variants need the graph strongly connected (ignoring nodes without
// edges): a closed walk cannot leave a strongly connected component it cannot
// return to. The open variant would also work on some graphs that are not,
// but those do not come up as state graphs, which are strongly connected.
//
// For the vanilla state graph with b props and maximum height h,
// out(v) = h-b+1 if a prop lands now and 1 (the empty beat) otherwise, and
// in(v) = 1 if a prop lands at h and b+1 otherwise. The graph is therefore balanced only
// in degenerate cases (h = b, b = 0, and b = 1 with h = 2), so in general the
// cover repeats transitions. A closed cover is a siteswap that performs every
// transition between the states at least once.
//
// Running time: the flow augments at most sum |in(v)-out(v)|/2 times, each a
// Dijkstra on the residual network, O(F (E + V) log V).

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
		return EdgeCover[T]{}, errors.New("graph is not strongly connected")
	}

	balance := make([]int, n) // in(v) - out(v)
	for e := range m {
		balance[from[e]]--
		balance[to[e]]++
	}

	// Flow network: graph nodes 0..n-1, source, sink, and for the open
	// variant the hub's two ends.
	src, sink := n, n+1
	f := newFlowNetwork(n + 4)
	edgeArc := make([]int, m)
	for e := range m {
		edgeArc[e] = f.addArc(from[e], to[e], math.MaxInt/2, 1)
	}
	need := 0
	for v, b := range balance {
		switch {
		case b > 0:
			f.addArc(src, v, b, 0)
			need += b
		case b < 0:
			f.addArc(v, sink, -b, 0)
		}
	}
	var hubIn, hubOut []int
	if open {
		zIn, zOut := n+2, n+3
		f.addArc(zIn, zOut, 1, 0)
		hubIn = make([]int, n)
		hubOut = make([]int, n)
		for v := range n {
			hubIn[v] = f.addArc(v, zIn, math.MaxInt/2, 0)
			hubOut[v] = f.addArc(zOut, v, math.MaxInt/2, 0)
		}
	}
	if got := f.minCostFlow(src, sink, need); got != need {
		// Cannot happen in a strongly connected graph.
		return EdgeCover[T]{}, fmt.Errorf("could only balance %d of %d", got, need)
	}

	// The balanced multigraph: every edge once plus its extra copies.
	adj := make([][]int, n)
	for e := range m {
		for range 1 + f.flow(edgeArc[e]) {
			adj[from[e]] = append(adj[from[e]], to[e])
		}
	}
	closed := true
	if open {
		start = -1
		for v := range n {
			if f.flow(hubOut[v]) > 0 {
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

// flowNetwork is a residual network for min-cost flow with non-negative
// costs. Arc i and its reverse are stored at 2i and 2i+1.
type flowNetwork struct {
	head []int
	to   []int
	cap  []int
	cost []int
	next []int
	orig []int // original capacity of forward arcs
}

func newFlowNetwork(n int) *flowNetwork {
	head := make([]int, n)
	for i := range head {
		head[i] = -1
	}
	return &flowNetwork{head: head}
}

// addArc adds an arc u -> v and returns its id.
func (f *flowNetwork) addArc(u, v, capacity, cost int) int {
	id := len(f.to)
	f.to = append(f.to, v, u)
	f.cap = append(f.cap, capacity, 0)
	f.cost = append(f.cost, cost, -cost)
	f.next = append(f.next, f.head[u], f.head[v])
	f.orig = append(f.orig, capacity, 0)
	f.head[u] = id
	f.head[v] = id + 1
	return id
}

// flow is the flow on the forward arc id.
func (f *flowNetwork) flow(id int) int { return f.orig[id] - f.cap[id] }

// minCostFlow sends up to want units from s to t at minimum cost by
// successive shortest paths, Dijkstra on potential-reduced costs. It returns
// the units sent.
func (f *flowNetwork) minCostFlow(s, t, want int) int {
	n := len(f.head)
	pot := make([]int, n) // all costs start non-negative
	dist := make([]int, n)
	prevArc := make([]int, n)
	sent := 0
	for sent < want {
		for i := range dist {
			dist[i] = math.MaxInt
			prevArc[i] = -1
		}
		dist[s] = 0
		pq := &flowPQ{{node: s}}
		for pq.Len() > 0 {
			it := heap.Pop(pq).(flowItem)
			u := it.node
			if it.dist > dist[u] {
				continue
			}
			for a := f.head[u]; a >= 0; a = f.next[a] {
				if f.cap[a] == 0 {
					continue
				}
				v := f.to[a]
				nd := dist[u] + f.cost[a] + pot[u] - pot[v]
				if nd < dist[v] {
					dist[v] = nd
					prevArc[v] = a
					heap.Push(pq, flowItem{node: v, dist: nd})
				}
			}
		}
		if dist[t] == math.MaxInt {
			break
		}
		for v := range n {
			if dist[v] != math.MaxInt {
				pot[v] += dist[v]
			}
		}
		push := want - sent
		for v := t; v != s; v = f.to[prevArc[v]^1] {
			push = min(push, f.cap[prevArc[v]])
		}
		for v := t; v != s; v = f.to[prevArc[v]^1] {
			f.cap[prevArc[v]] -= push
			f.cap[prevArc[v]^1] += push
		}
		sent += push
	}
	return sent
}

type flowItem struct{ node, dist int }

type flowPQ []flowItem

func (pq flowPQ) Len() int           { return len(pq) }
func (pq flowPQ) Less(i, j int) bool { return pq[i].dist < pq[j].dist }
func (pq flowPQ) Swap(i, j int)      { pq[i], pq[j] = pq[j], pq[i] }
func (pq *flowPQ) Push(x any)        { *pq = append(*pq, x.(flowItem)) }
func (pq *flowPQ) Pop() any {
	old := *pq
	it := old[len(old)-1]
	*pq = old[:len(old)-1]
	return it
}

// ShortestClosedEdgeCover finds a shortest closed walk from start through
// every transition of the state graph: a siteswap that performs each of them.
func (g *StateGraph) ShortestClosedEdgeCover(start string) (EdgeCover[string], error) {
	return g.g.ShortestClosedEdgeCover(start)
}

// ShortestOpenEdgeCover finds a shortest walk through every transition of
// the state graph, starting and ending in whichever states are best.
func (g *StateGraph) ShortestOpenEdgeCover() (EdgeCover[string], error) {
	return g.g.ShortestOpenEdgeCover()
}

// WalkThrows returns the throws of each step of a walk through a state graph,
// "0" for an empty beat and multiplex throws in brackets.
func WalkThrows(walk []string) ([]string, error) {
	throws := make([]string, 0, max(len(walk)-1, 0))
	for i := 1; i < len(walk); i++ {
		a, err := NewMultiplexState(walk[i-1])
		if err != nil {
			return nil, err
		}
		b, err := NewMultiplexState(walk[i])
		if err != nil {
			return nil, err
		}
		ts, ok := Adjacent(a, b)
		if !ok {
			return nil, fmt.Errorf("no transition from %s to %s", walk[i-1], walk[i])
		}
		var s strings.Builder
		for _, t := range ts {
			s.WriteString(t.String())
		}
		switch {
		case len(ts) == 0:
			throws = append(throws, "0")
		case len(ts) > 1:
			throws = append(throws, "["+s.String()+"]")
		default:
			throws = append(throws, s.String())
		}
	}
	return throws, nil
}
