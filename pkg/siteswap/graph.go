package siteswap

import (
	"fmt"
)

// VanillaGraph is a directed graph
// the nodes are vanilla states
// the edges are transitions between states with a given throw height
type VanillaGraph struct {
	// Adjacency list
	edges map[VanillaState][]StateEdge[VanillaState]
}

// NewVanillaGraph creates a new VanillaGraph
// with states that have exactly the given number of props and maximum throw height
func NewVanillaGraph(props int, maxHeight Height) *VanillaGraph {
	// there are many options to construct this graph
	// there would also be many options to filter it
	g := &VanillaGraph{
		edges: make(map[VanillaState][]StateEdge[VanillaState]),
	}

	// for all the possible states, find all possible transitions

	for state := range EnumerateStates(props, maxHeight) {
		g.edges[state] = append(g.edges[state], state.FollowingStates(maxHeight)...)
	}

	return g
}

// Digraph returns the graph in grpahviz format
func (g *VanillaGraph) Digraph() string {
	maxLen := 0
	for n := range g.edges {
		if l := n.Len(); l > maxLen {
			maxLen = l
		}
	}
	width := float64(maxLen) * 0.11
	s := "digraph VanillaGraph {\n"
	s += "  rankdir=LR;\n"
	s += "  splines=true;\n"
	s += fmt.Sprintf("  node [shape=circle, width=%.1f, height=%.1f, fixedsize=true];\n", width, width)
	for from, edges := range g.edges {
		for _, edge := range edges {
			s += fmt.Sprintf("  \"%s\" -> \"%s\" [label=\"%d\"];\n", from, edge.state, edge.height)
		}
	}
	s += "}\n"
	return s
}
