package graph

import (
	"cmp"
	"container/heap"
	"maps"
	"slices"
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

// AddNode adds a node to the graph, with no edges of its own yet
func (g *Graph[T]) AddNode(node T) {
	g.label(node)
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
