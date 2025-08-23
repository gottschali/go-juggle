package siteswap

import (
	"cmp"
	"container/list"
	"fmt"
	"slices"
)

// VanillaGraph is a directed graph
// the nodes are vanilla states
// the edges are transitions between states with a given throw height
type VanillaGraph struct {
	// Adjacency list
	adj map[VanillaState][]StateEdge[VanillaState]
}

// NewMultiGraphFromPattern creates a VanillaGraph from a given VanillaSiteswap pattern
// The nodes are the states in the pattern connected by the height of the throws
func NewMultiGraphFromPattern(s *VanillaSiteswap) *VanillaGraph {
	g := &VanillaGraph{
		adj: make(map[VanillaState][]StateEdge[VanillaState]),
	}
	states := s.VStates()
	period := len(states)
	for i, state := range states {
		nextState := states[(i+1)%period]
		throwHeight := s.heights[i]
		g.adj[state] = append(g.adj[state], StateEdge[VanillaState]{
			state:  nextState,
			height: throwHeight,
		})
	}
	return g
}

// Nodes returns the nodes of the graph in sorted order
func (g *VanillaGraph) Nodes() []VanillaState {
	return SortedKeys(g.adj)
}

// CompressEdges turns a multi-graph into a simple graph by merging multiple edges between the same nodes
func (g *VanillaGraph) CompressEdges() {
	for n, edges := range g.adj {
		slices.SortFunc(edges, func(a, b StateEdge[VanillaState]) int {
			return cmp.Compare(a.state, b.state)
		})
		g.adj[n] = slices.Compact(edges)
	}
}

// NewVanillaGraph creates a new VanillaGraph
// with states that have exactly the given number of props and maximum throw height
func NewVanillaGraph(props int, maxHeight Height) *VanillaGraph {
	// there are many options to construct this graph
	// there would also be many options to filter it
	g := &VanillaGraph{
		adj: make(map[VanillaState][]StateEdge[VanillaState]),
	}

	// for all the possible states, find all possible transitions

	for state := range EnumerateStates(props, maxHeight) {
		g.adj[state] = append(g.adj[state], state.FollowingStates(maxHeight)...)
	}

	return g
}

// Digraph returns the graph in grpahviz format
func (g *VanillaGraph) Digraph() string {
	maxLen := 0
	for n := range g.adj {
		if l := n.Len(); l > maxLen {
			maxLen = l
		}
	}
	width := float64(maxLen) * 0.13
	s := "digraph VanillaGraph {\n"
	s += "  rankdir=LR;\n"
	s += "  splines=true;\n"
	s += fmt.Sprintf("  node [shape=circle, width=%.1f, height=%.1f, fixedsize=true];\n", width, width)
	for _, from := range g.Nodes() {
		edges := g.adj[from]
		for _, edge := range edges {
			s += fmt.Sprintf("  \"%s\" -> \"%s\" [label=\"%d\"];\n", from, edge.state, edge.height)
		}
	}
	s += "}\n"
	return s
}

type shortestPathKey struct {
	node VanillaState
	mask int
}

type shortestPathState struct {
	shortestPathKey
	dist   int
	parent *shortestPathState
	// for only shortest path we don't need more
	start VanillaState
}

// ShortestCycleVisiting finds the shortest path that visits all the given nodes at least once
// and returns to the starting node
func (g *VanillaGraph) ShortestCycleVisiting(toVisit []VanillaState) (path []VanillaState, err error) {
	targetMask := 0
	queue := list.New()
	visited := make(map[shortestPathKey]struct{})
	label := make(map[VanillaState]int)
	for i, n := range g.Nodes() {
		label[n] = i
	}
	for _, n := range toVisit {
		l, ok := label[n]
		if !ok {
			continue
		}
		targetMask |= (1 << l)
		sk := shortestPathKey{n, 1 << l}
		initialState := &shortestPathState{
			shortestPathKey: sk,
			start:           n,
		}
		queue.PushBack(initialState)
		visited[sk] = struct{}{}
	}
	for queue.Len() > 0 {
		elem := queue.Front()
		queue.Remove(elem)
		currentState := elem.Value.(*shortestPathState)
		done := currentState.mask&targetMask == targetMask && currentState.node == currentState.start
		if done {
			// reconstruct path
			for s := currentState; s != nil; s = s.parent {
				path = append(path, s.node)
			}
			slices.Reverse(path)
			return
		}
		edges := g.adj[currentState.node]
		for _, edge := range edges {
			sk := shortestPathKey{
				node: edge.state,
				mask: currentState.mask | (1 << label[edge.state]),
			}
			if _, ok := visited[sk]; ok {
				continue
			}
			bfsState := &shortestPathState{
				shortestPathKey: sk,
				dist:            currentState.dist + 1,
				parent:          currentState,
				start:           currentState.start,
			}
			visited[sk] = struct{}{}
			queue.PushBack(bfsState)
		}
	}

	return
}
