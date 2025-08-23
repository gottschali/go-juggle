package siteswap

import (
	"cmp"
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
	width := float64(maxLen) * 0.11
	s := "digraph VanillaGraph {\n"
	s += "  rankdir=LR;\n"
	s += "  splines=true;\n"
	s += fmt.Sprintf("  node [shape=circle, width=%.1f, height=%.1f, fixedsize=true];\n", width, width)
	for _, from := range SortedKeys(g.adj) {
		edges := g.adj[from]
		for _, edge := range edges {
			s += fmt.Sprintf("  \"%s\" -> \"%s\" [label=\"%d\"];\n", from, edge.state, edge.height)
		}
	}
	s += "}\n"
	return s
}
