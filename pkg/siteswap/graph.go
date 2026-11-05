package siteswap

import (
	"cmp"
	"container/heap"
	"fmt"
	"maps"
	"slices"
	"strings"

	"github.com/gottschali/go-juggle/pkg/prelude"
)

// Graph represents a (multi)-graph using an adjacency list representation.
type Graph[T cmp.Ordered] struct {
	// adjacency list, using normalized node labels
	edges map[int][]T
	// internal incremental labels for nodes
	labels        map[T]int
	inverseLabels map[int]T
	currentLabel  int
}

// WeightedGraph represents a weighted (multi)-graph using an adjacency list representation.
type WeightedGraph[T cmp.Ordered] struct {
	Graph[T]
	weights map[int][]int
}

// NewGraph creates a new empty (multi)-graph
func NewGraph[T cmp.Ordered]() *Graph[T] {
	return &Graph[T]{
		edges:         make(map[int][]T),
		labels:        make(map[T]int),
		inverseLabels: make(map[int]T),
	}
}

// NewWeightedGraph creates a new empty weighted (multi)-graph
func NewWeightedGraph[T cmp.Ordered]() *WeightedGraph[T] {
	return &WeightedGraph[T]{
		Graph:   *NewGraph[T](),
		weights: make(map[int][]int),
	}
}

func (g *Graph[T]) label(node T) int {
	if l, ok := g.labels[node]; ok {
		return l
	}
	g.labels[node] = g.currentLabel
	g.inverseLabels[g.currentLabel] = node
	g.currentLabel++
	return g.labels[node]
}

// AddEdge add a directed edges from 'from' to 'to'
func (g *Graph[T]) AddEdge(from T, to ...T) {
	f := g.label(from)
	for _, t := range to {
		g.label(t) // Ensure all 'to' nodes are also labeled
	}
	g.edges[f] = append(g.edges[f], to...)
}

// AddEdge add a directed edges from 'from' to 'to' with a given weight
func (g *WeightedGraph[T]) AddEdge(from T, to T, weight int) {
	f := g.label(from)
	g.label(to) // Ensure 'to' node is also labeled
	g.edges[f] = append(g.edges[f], to)
	g.weights[f] = append(g.weights[f], weight)
}

// Nodes returns the nodes of the graph in sorted order
func (g *Graph[T]) Nodes() []T {
	return slices.Sorted(maps.Keys(g.labels))
}

// Neighbors returns the neighbors of the given node in particular order
func (g *Graph[T]) Neighbors(node T) []T {
	return g.edges[g.label(node)]
}

// Neighbors returns the neighbors of the given node in particular order
func (g *WeightedGraph[T]) Neighbors(node T) ([]T, []int) {
	return g.edges[g.label(node)], g.weights[g.label(node)]
}

// Compact returns a compact representation of the graph, merging multiple edges between the same nodes
func (g *Graph[T]) Compact() *Graph[T] {
	compactGraph := NewGraph[T]()
	// Preserve all nodes (including isolated ones) and their identity.
	for _, node := range g.Nodes() {
		compactGraph.label(node)
	}
	for from, neighbors := range g.edges {
		sorted := slices.Clone(neighbors)
		slices.Sort(sorted)
		compactGraph.AddEdge(g.inverseLabels[from], slices.Compact(sorted)...)
	}
	return compactGraph
}

type shortestPathKey[T any] struct {
	node  T
	mask  int
	start T
}

// Computes all-to-all shortest paths in O(n³)
// the labels of the nodes are used
// distance -1 means no path
// prev can be used to reconstruct paths
func (g *Graph[T]) floydWarshall() (dp [][]int, prev [][]int) {
	n := g.currentLabel
	dp = make([][]int, n)
	prev = make([][]int, n)
	for i := range dp {
		dp[i] = make([]int, n)
		prev[i] = make([]int, n)
	}
	for i := range n {
		for j := range n {
			dp[i][j] = -1
			prev[i][j] = -1
		}
		prev[i][i] = i
	}
	for from, neighbors := range g.edges {
		for _, to := range neighbors {
			dp[from][g.label(to)] = 1
			prev[from][g.label(to)] = from
		}
	}

	connected := func(a, b int) bool {
		return dp[a][b] != -1
	}

	for k := range n {
		for i := range n {
			for j := range n {
				if !connected(i, k) || !connected(k, j) {
					continue
				}
				newDist := dp[i][k] + dp[k][j]
				if !connected(i, j) || newDist < dp[i][j] {
					dp[i][j] = newDist
					prev[i][j] = prev[k][j]
				}
			}
		}
	}

	return
}

type shortestPathState[T any] struct {
	shortestPathKey[T]
	dist   int
	parent *shortestPathState[T]
}

type pqItem[T any] struct {
	node  T
	dist  int
	index int
}

// min-heap by dist
type pqType[T any] []pqItem[T]

func (pq pqType[T]) Len() int           { return len(pq) }
func (pq pqType[T]) Less(i, j int) bool { return pq[i].dist < pq[j].dist }
func (pq pqType[T]) Swap(i, j int) {
	pq[i], pq[j] = pq[j], pq[i]
	pq[i].index = i
	pq[j].index = j
}
func (pq *pqType[T]) Push(x any) {
	item := x.(pqItem[T])
	item.index = len(*pq)
	*pq = append(*pq, item)
}
func (pq *pqType[T]) Pop() any {
	old := *pq
	n := len(old)
	item := old[n-1]
	*pq = old[:n-1]
	return item
}

// Dijkstra using a priority queue (min-heap)
func (g *WeightedGraph[T]) Dijkstra(start T) (dist map[T]int, prev map[T]T) {
	dist = make(map[T]int)
	prev = make(map[T]T)
	for n := range g.labels {
		dist[n] = -1
	}
	dist[start] = 0

	pq := &pqType[T]{}
	heap.Init(pq)
	heap.Push(pq, pqItem[T]{node: start, dist: 0})

	visited := make(map[T]struct{})

	for pq.Len() > 0 {
		item := heap.Pop(pq).(pqItem[T])
		u := item.node
		if _, ok := visited[u]; ok {
			continue
		}
		visited[u] = struct{}{}
		edges, weights := g.Neighbors(u)
		for i, v := range edges {
			weight := weights[i]
			newDist := dist[u] + weight
			if dist[v] == -1 || newDist < dist[v] {
				dist[v] = newDist
				prev[v] = u
				heap.Push(pq, pqItem[T]{node: v, dist: newDist})
			}
		}
	}
	return
}

// tsp finds the shortest path that visits all nodes and returns to the starting node
// using Dijkstra with Bitmask
// O(n² * 2^n) time and O(n * 2^n) space complexity
func (g *WeightedGraph[T]) tsp() (path []T, err error) {
	// Handle edge case: empty graph
	if len(g.labels) == 0 {
		return nil, fmt.Errorf("empty graph")
	}

	// Handle edge case: single node
	if len(g.labels) == 1 {
		for node := range g.labels {
			return []T{node, node}, nil
		}
	}

	// TODO: could probably use WeightedGraph[shortestPathKey[T]] for clean code?
	// not directly clear, nodes would need to depend only on label
	pq := &pqType[*shortestPathState[T]]{} // now dist is redundant
	heap.Init(pq)
	visited := make(map[shortestPathKey[T]]struct{})
	dist := make(map[shortestPathKey[T]]int)
	targetMask := 0
	for n, l := range g.labels {
		targetMask |= (1 << l)
		sk := shortestPathKey[T]{
			node:  n,
			mask:  1 << l,
			start: n,
		}
		initialState := &shortestPathState[T]{
			shortestPathKey: sk,
		}
		heap.Push(pq, pqItem[*shortestPathState[T]]{node: initialState, dist: 0})
		dist[sk] = 0
	}
	for pq.Len() > 0 {
		elem := heap.Pop(pq).(pqItem[*shortestPathState[T]])
		currentState := elem.node
		sk := shortestPathKey[T]{
			node: currentState.node,
			mask: currentState.mask,
		}
		if _, ok := visited[sk]; ok { // already visited
			continue
		}
		done := currentState.mask&targetMask == targetMask && currentState.start == currentState.node
		if done {
			// reconstruct path
			for s := currentState; s != nil; s = s.parent {
				path = append(path, s.node)
			}
			slices.Reverse(path)
			return
		}
		visited[currentState.shortestPathKey] = struct{}{}
		edges, weights := g.Neighbors(currentState.node)
		for i, v := range edges {
			weight := weights[i]
			newDist := currentState.dist + weight
			sk := shortestPathKey[T]{
				node:  v,
				mask:  currentState.mask | (1 << g.label(v)),
				start: currentState.start,
			}
			if dv, ok := dist[sk]; !ok || newDist < dv {
				dist[sk] = newDist
				newState := &shortestPathState[T]{
					shortestPathKey: sk,
					dist:            newDist,
					parent:          currentState,
				}
				heap.Push(pq, pqItem[*shortestPathState[T]]{node: newState, dist: newDist})
			}
		}
	}
	return nil, fmt.Errorf("no path found")
}

// example 6 plz siteswap 11 out of 84 nodes needed
// 95s -> 110ms

// ShortestCycleVisiting finds the shortest path that visits all the given nodes at least once
// and returns to the starting node. An error is returned if no such path exists,
// for example if the nodes are not all in the same connected component or do not exist in the graph.
// we use an optimization to reduce the problem to tsp on a smaller graph.
// O(n'² * 2^n' + n³) time and O(n' * 2^n' + n²) space complexity,
// For n' << n, where n' is the number of nodes to visit and n is the total number of nodes in the graph,
// this can be reasonably efficient.
func (g *Graph[T]) ShortestCycleVisiting(toVisit []T) ([]T, error) {
	if len(toVisit) == 0 {
		return nil, fmt.Errorf("no nodes to visit")
	}
	if len(toVisit) == 1 {
		return toVisit, nil
	}
	for _, n := range toVisit {
		if _, ok := g.labels[n]; !ok {
			return nil, fmt.Errorf("node %v not in graph", n)
		}
	}
	dp, prev := g.floydWarshall()
	smallG := NewWeightedGraph[T]()
	for i, from := range toVisit {
		for j, to := range toVisit {
			if i == j {
				continue
			}
			if dist := dp[g.label(from)][g.label(to)]; dist != -1 {
				smallG.AddEdge(from, to, dist)
			}
		}
	}
	path, err := smallG.tsp()
	if err != nil {
		return nil, err
	}
	// fmt.Println("small graph path:", path)
	// for i := 0; i < len(path); i++ {
	// 	fmt.Printf("%v (%d) -> ", path[i], dp[g.label(path[i])][g.label(path[(i+1)%len(path)])])
	// }
	fullPath := []T{path[0]}

	for i := 1; i < len(path); i++ {
		a := path[i-1]
		b := path[i]
		// we find the path from a to b using prev
		subPath := []T{b}
		al := g.label(a)
		c := g.label(b)
		for c = prev[al][c]; c != al; c = prev[al][c] {
			subPath = append(subPath, g.inverseLabels[c])
		}
		slices.Reverse(subPath)
		fullPath = append(fullPath, subPath...)
	}
	return fullPath, nil
}

// NewFullGraph creates a new state graph
// with states that have exactly the given number of props and maximum throw height
func NewFullGraph(props int, maxHeight Height, multiplex int) *StateGraph {
	// there are many options to construct this graph
	// there would also be many options to filter it
	g := &StateGraph{
		g: NewGraph[string](),
	}
	// for all the possible states, find all possible transitions
	if multiplex <= 1 {
		for state := range EnumerateStates(props, maxHeight) {
			states, _ := state.FollowingStates(maxHeight)
			g.g.AddEdge(state.String(), prelude.Map(states, func(s VanillaState) string {
				return s.String()
			})...)
		}
	} else {
		for _, state := range enumerateMultiplexStates(uint(props), maxHeight, multiplex) {
			// Collapse to a simple graph: at most one edge per distinct target
			// state, so the rendered diagram shows a single canonical
			// transition (with its throw label) between two nodes rather than
			// one edge per prop-identity permutation.
			seen := make(map[string]struct{})
			targets := make([]string, 0)
			for _, s := range state.FollowingStates(maxHeight, uint(multiplex)) {
				str := s.String()
				if _, ok := seen[str]; ok {
					continue
				}
				seen[str] = struct{}{}
				targets = append(targets, str)
			}
			g.g.AddEdge(state.String(), targets...)
		}
	}
	return g
}

// StateGraph represents a directed graph of states
type StateGraph struct {
	g *Graph[string]
	// sync, in a graph of sync states, holds the throws of each edge out
	// of a state, in the order of g's edges: unlike one hand's states, two
	// sync states can be joined by throws that differ only in the hand
	// they land in, (4,4) and (4x,4x), so the throws are not read off the
	// states as Adjacent does. It is nil in any other graph.
	sync map[string][]syncThrows
}

// NewStateGraph creates a new state graph from the given siteswap
// by connecting each state to the next state in the siteswap
// this is a multi-graph, as there may be multiple edges between the same states
func NewStateGraph(s *Siteswap) *StateGraph {
	if s.Flags.Sync {
		// a sync pattern's throws, crossed or not, are its own: read
		// them off the pattern rather than its states
		if _, p, err := read(s.Notation); err == nil && p != nil && p.soloSync() {
			return p.syncStateGraph()
		}
	}
	g := NewGraph[string]()
	vg := &StateGraph{
		g: g,
	}
	states := s.States
	period := len(states)
	for i, state := range states {
		nextState := states[(i+1)%period]
		g.AddEdge(state.String(), nextState.String())
	}
	return vg
}

// Nodes returns the nodes of the graph in sorted order
func (g *StateGraph) Nodes() []string {
	return g.g.Nodes()
}

// CompressEdges turns a multi-graph into a simple graph by merging multiple edges between the same nodes
func (g *StateGraph) CompressEdges() {
	if g.sync != nil {
		g.compactSync()
		return
	}
	g.g = g.g.Compact()
}

// GraphNode is a node in the structured JSON representation of a state graph.
type GraphNode struct {
	ID     string `json:"id" example:"111" doc:"State notation used as the node identifier"`
	Label  string `json:"label" example:"111" doc:"Display label for the node"`
	Props  int    `json:"props" example:"3" doc:"Number of props in this state"`
	Ground bool   `json:"ground" doc:"Whether this is the ground state of its prop count (every beat has one landing)"`
}

// GraphEdge is a directed edge in the structured JSON representation of a state graph.
type GraphEdge struct {
	From    string   `json:"from" example:"111" doc:"Source state"`
	To      string   `json:"to" example:"111" doc:"Target state"`
	Throws  []string `json:"throws" example:"[\"3\"]" doc:"Throws performed during this transition"`
	Label   string   `json:"label" example:"3" doc:"Concatenated throw label (multiplex throws are wrapped in brackets)"`
	Heights []int    `json:"heights" example:"[3]" doc:"Numeric height of each throw performed during this transition, in the order of throws"`
}

// GraphJSON is a structured, JSON-friendly representation of a state graph.
// It is intended to be consumed by clients that want to render the graph
// interactively, in contrast to the pre-rendered SVG output.
type GraphJSON struct {
	Nodes []GraphNode `json:"nodes" doc:"States of the graph"`
	Edges []GraphEdge `json:"edges" doc:"Directed state transitions"`
}

// JSON returns a structured representation of the state graph suitable for
// JSON serialization. Multiple transitions between the same pair of states are
// represented as separate edges, mirroring the multi-graph semantics also used
// by Digraph.
func (g *StateGraph) JSON() GraphJSON {
	if g.sync != nil {
		return g.syncJSON()
	}
	nodeIDs := g.Nodes()
	nodes := make([]GraphNode, 0, len(nodeIDs))
	for _, id := range nodeIDs {
		props := 0
		ground := false
		if s, err := NewMultiplexState(id); err == nil {
			props = s.Props()
			ground = props >= 0 && id == strings.Repeat("1", props)
		}
		nodes = append(nodes, GraphNode{
			ID:     id,
			Label:  id,
			Props:  props,
			Ground: ground,
		})
	}

	edges := make([]GraphEdge, 0)
	for _, from := range nodeIDs {
		a, errA := NewMultiplexState(from)
		for _, neighbor := range g.g.Neighbors(from) {
			// Default to a "0" beat (nothing thrown), matching Digraph's labeling.
			throws := []string{"0"}
			heights := []int{0}
			label := "0"
			if errA == nil {
				if b, errB := NewMultiplexState(neighbor); errB == nil {
					if ts, ok := Adjacent(a, b); ok && len(ts) > 0 {
						throws = make([]string, len(ts))
						heights = make([]int, len(ts))
						for i, t := range ts {
							throws[i] = t.String()
							heights[i] = int(t.Height())
						}
						label = prelude.JoinStringer(ts, "")
						if len(ts) > 1 {
							label = "[" + label + "]"
						}
					}
				}
			}
			edges = append(edges, GraphEdge{
				From:    from,
				To:      neighbor,
				Throws:  throws,
				Label:   label,
				Heights: heights,
			})
		}
	}
	return GraphJSON{Nodes: nodes, Edges: edges}
}

// Digraph returns a Graphviz digraph representation of the state graph
func (g *StateGraph) Digraph() string {
	maxLen := 0
	for _, n := range g.Nodes() {
		if l := len(n); l > maxLen {
			maxLen = l
		}
	}
	width := float64(maxLen) * 0.13
	var s strings.Builder
	s.WriteString("digraph VanillaGraph {\n")
	s.WriteString("  rankdir=LR;\n")
	s.WriteString("  splines=true;\n")
	fmt.Fprintf(&s, "  node [shape=circle, width=%.1f, height=%.1f, fixedsize=true];\n", width, width)
	for _, from := range g.Nodes() {
		edges := g.g.Neighbors(from)
		for i, neighbor := range edges {
			if g.sync != nil {
				fmt.Fprintf(&s, "  \"%s\" -> \"%s\" [label=\"%s\"];\n", from, neighbor, g.sync[from][i].label)
				continue
			}
			a, _ := NewMultiplexState(from)
			b, _ := NewMultiplexState(neighbor)
			ts, _ := Adjacent(a, b)
			tss := prelude.JoinStringer(ts, "")
			switch {
			case len(ts) == 0:
				// empty head: a "0" beat (nothing thrown)
				tss = "0"
			case len(ts) > 1:
				// multiplex throw: group heights in brackets, e.g. [33]
				tss = "[" + tss + "]"
			}
			fmt.Fprintf(&s, "  \"%s\" -> \"%s\" [label=\"%s\"];\n", from, neighbor, tss)
		}
	}
	s.WriteString("}\n")
	return s.String()
}

// ShortestCycleVisiting finds the shortest path that visits all the given nodes at least once
func (g *StateGraph) ShortestCycleVisiting(toVisit []string) ([]string, error) {
	return g.g.ShortestCycleVisiting(toVisit)
}
