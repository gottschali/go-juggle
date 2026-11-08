package graph

import (
	"errors"
	"fmt"
	"math"
	"slices"
)

// Shortest closed walk visiting given nodes: a travelling salesman problem
// over the nodes to visit, whatever the size of the graph around them.
//
// A breadth-first search from each node to visit gives the fewest edges
// between any two of them, in O(k (V + E)) for k nodes. Between visits a walk
// may as well take a shortest path, so only the order of the visits is left,
// and Held-Karp finds the best one exactly: for each set of groups and the
// node a walk ended on, the shortest walk from the start through that set.
//
// The generalised form visits one node of each group, whichever is best. A
// closed walk passes through its fixed group at some node, so it is enough to
// start from each node of the smallest group. With g groups, k nodes and s
// nodes in the smallest group that is O(s k² 2^g) time and O(k 2^g) space.
//
// An open walk starts in the first group and ends in the last, so its fixed
// group is the first, and the table's answer is read off the last group's
// nodes without the way back.

// The limits of ShortestCycleVisitingAny and ShortestPathVisitingAny, about 32 MB and a few seconds in the
// browser's wasm module. They allow 18 single nodes, or a dozen groups of five.
const (
	maxVisitCells int64 = 1 << 22
	maxVisitSteps int64 = 1 << 29
)

// ErrTooManyToVisit is the error for a visit too expensive to search for.
var ErrTooManyToVisit = errors.New("too many to visit in one walk")

// VisitStop is where a walk visits one of the groups it was given.
type VisitStop struct {
	// Group is the index of the group.
	Group int
	// Index is the position in the walk.
	Index int
}

// Visit is a walk that visits given groups of nodes.
type Visit[T comparable] struct {
	// Walk lists the nodes in order; a closed walk ends where it starts. A
	// walk that needs no edges has a single node.
	Walk []T
	// Stops is each group's visit in the order of the walk, starting with
	// group 0 at index 0.
	Stops []VisitStop
}

// ShortestCycleVisiting finds a shortest closed walk that visits all the given
// nodes at least once. It errors if no such walk exists, for example if a node
// is not in the graph or the nodes do not reach each other.
func (g *Graph[T]) ShortestCycleVisiting(toVisit []T) ([]T, error) {
	visit, err := g.ShortestCycleVisitingAny(singletons(toVisit))
	return visit.Walk, err
}

// ShortestPathVisiting finds a shortest walk from the first of the given
// nodes to the last that visits all the others on the way, in whichever
// order is shortest. It errors like ShortestCycleVisiting.
func (g *Graph[T]) ShortestPathVisiting(toVisit []T) ([]T, error) {
	visit, err := g.ShortestPathVisitingAny(singletons(toVisit))
	return visit.Walk, err
}

func singletons[T any](nodes []T) [][]T {
	groups := make([][]T, len(nodes))
	for i, n := range nodes {
		groups[i] = []T{n}
	}
	return groups
}

// ShortestCycleVisitingAny finds a shortest closed walk that visits at least
// one node of each group. It errors like ShortestCycleVisiting, and with
// ErrTooManyToVisit when the search would take too long (see the limits above).
func (g *Graph[T]) ShortestCycleVisitingAny(groups [][]T) (Visit[T], error) {
	return g.shortestVisit(groups, false)
}

// ShortestPathVisitingAny finds a shortest walk that starts at a node of the
// first group, visits a node of each of the others and ends at a node of the
// last. It errors like ShortestCycleVisitingAny.
func (g *Graph[T]) ShortestPathVisitingAny(groups [][]T) (Visit[T], error) {
	return g.shortestVisit(groups, true)
}

func (g *Graph[T]) shortestVisit(groups [][]T, open bool) (Visit[T], error) {
	if len(groups) == 0 {
		return Visit[T]{}, errors.New("no nodes to visit")
	}
	// Each candidate is a node of a group; a node in two groups is two.
	fixed := 0
	var nodes, groupOf []int
	for i, group := range groups {
		if len(group) == 0 {
			return Visit[T]{}, fmt.Errorf("group %d has no nodes", i)
		}
		if !open && len(group) < len(groups[fixed]) {
			fixed = i
		}
		for _, n := range group {
			label, ok := g.labels[n]
			if !ok {
				return Visit[T]{}, fmt.Errorf("node %v not in graph", n)
			}
			nodes = append(nodes, label)
			groupOf = append(groupOf, i)
		}
	}
	if err := checkVisitSize(len(groups), len(nodes), len(groups[fixed])); err != nil {
		return Visit[T]{}, err
	}

	adj := g.labelAdjacency()
	dist := candidateDistances(adj, nodes)
	end := -1
	if open {
		end = len(groups) - 1
	}
	order := shortestVisitOrder(dist, groupOf, len(groups), fixed, end)
	if order == nil {
		return Visit[T]{}, errors.New("no walk visits all of them")
	}
	// Group 0 first, so the walk starts where the caller's list does.
	first := slices.IndexFunc(order, func(c int) bool { return groupOf[c] == 0 })
	order = slices.Concat(order[first:], order[:first])

	visit := Visit[T]{Walk: []T{g.inverseLabels[nodes[order[0]]]}}
	for i, c := range order {
		visit.Stops = append(visit.Stops, VisitStop{Group: groupOf[c], Index: len(visit.Walk) - 1})
		if open && i == len(order)-1 {
			break
		}
		next := nodes[order[(i+1)%len(order)]]
		for _, n := range pathBetween(adj, nodes[c], next) {
			visit.Walk = append(visit.Walk, g.inverseLabels[n])
		}
	}
	return visit, nil
}

// checkVisitSize rejects a search over the limits.
func checkVisitSize(groups, candidates, starts int) error {
	if groups-1 < 40 {
		cells := int64(candidates) << (groups - 1)
		if cells <= maxVisitCells && cells*int64(candidates)*int64(starts) <= maxVisitSteps {
			return nil
		}
	}
	return fmt.Errorf("%w: %d groups of %d nodes", ErrTooManyToVisit, groups, candidates)
}

// labelAdjacency is the graph's edges by node label.
func (g *Graph[T]) labelAdjacency() [][]int {
	adj := make([][]int, g.currentLabel)
	for u := range adj {
		adj[u] = make([]int, len(g.edges[u]))
		for i, t := range g.edges[u] {
			adj[u][i] = g.labels[t]
		}
	}
	return adj
}

// bfs returns the edges from start to every node, -1 where there is no path,
// and each node's predecessor on a shortest path.
func bfs(adj [][]int, start int) (dist, prev []int) {
	dist = make([]int, len(adj))
	prev = make([]int, len(adj))
	for i := range dist {
		dist[i] = -1
	}
	dist[start] = 0
	queue := []int{start}
	for head := 0; head < len(queue); head++ {
		u := queue[head]
		for _, v := range adj[u] {
			if dist[v] < 0 {
				dist[v] = dist[u] + 1
				prev[v] = u
				queue = append(queue, v)
			}
		}
	}
	return dist, prev
}

// candidateDistances is the fewest edges between each pair of nodes, -1 for no
// path.
func candidateDistances(adj [][]int, nodes []int) [][]int {
	byStart := make(map[int][]int)
	out := make([][]int, len(nodes))
	for i, from := range nodes {
		if _, ok := byStart[from]; !ok {
			d, _ := bfs(adj, from)
			row := make([]int, len(nodes))
			for j, to := range nodes {
				row[j] = d[to]
			}
			byStart[from] = row
		}
		out[i] = byStart[from]
	}
	return out
}

// pathBetween is a shortest path from one node to another, without the first
// node: empty if they are the same.
func pathBetween(adj [][]int, from, to int) []int {
	if from == to {
		return nil
	}
	_, prev := bfs(adj, from)
	var path []int
	for n := to; n != from; n = prev[n] {
		path = append(path, n)
	}
	slices.Reverse(path)
	return path
}

// shortestVisitOrder returns the candidates to stop at, one per group and
// starting in the fixed group, for the shortest closed tour, or with end at
// least 0 for the shortest walk that ends in group end; nil if there is none.
// It is Held-Karp over the groups other than the fixed one.
func shortestVisitOrder(dist [][]int, groupOf []int, groups, fixed, end int) []int {
	// The fixed group's candidates are the starts; the others get a bit each
	// for their group, and an index into the table.
	var starts, rest, bits []int
	for c, group := range groupOf {
		switch {
		case group == fixed:
			starts = append(starts, c)
		case group < fixed:
			rest, bits = append(rest, c), append(bits, 1<<group)
		default:
			rest, bits = append(rest, c), append(bits, 1<<(group-1))
		}
	}
	if len(rest) == 0 {
		return starts[:1]
	}
	const unreachable = int32(math.MaxInt32)
	full := 1<<(groups-1) - 1
	table := make([]int32, (full+1)*len(rest))
	parent := make([]int32, len(table))

	var best []int
	bestLen := math.MaxInt
	for _, start := range starts {
		for i := range table {
			table[i] = unreachable
		}
		for i, c := range rest {
			if d := dist[start][c]; d >= 0 {
				table[bits[i]*len(rest)+i] = int32(d)
				parent[bits[i]*len(rest)+i] = -1
			}
		}
		for mask := 1; mask <= full; mask++ {
			row := table[mask*len(rest) : (mask+1)*len(rest)]
			for i, length := range row {
				if length == unreachable {
					continue
				}
				from := dist[rest[i]]
				for j, c := range rest {
					if mask&bits[j] != 0 || from[c] < 0 {
						continue
					}
					cell := (mask|bits[j])*len(rest) + j
					if l := length + int32(from[c]); l < table[cell] {
						table[cell] = l
						parent[cell] = int32(i)
					}
				}
			}
		}
		last := -1
		for i, c := range rest {
			length := table[full*len(rest)+i]
			back := 0
			if end < 0 {
				back = dist[c][start]
			} else if groupOf[c] != end {
				continue
			}
			if length != unreachable && back >= 0 && int(length)+back < bestLen {
				bestLen = int(length) + back
				last = i
			}
		}
		if last < 0 {
			continue
		}
		best = []int{start}
		for mask, i := full, last; i >= 0; {
			best = append(best, rest[i])
			p := int(parent[mask*len(rest)+i])
			mask &^= bits[i]
			i = p
		}
		slices.Reverse(best[1:])
	}
	return best
}
