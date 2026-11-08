package siteswap

import (
	"fmt"
	"strings"

	"github.com/gottschali/go-juggle/pkg/graph"
	"github.com/gottschali/go-juggle/pkg/prelude"
)

// NewFullGraph creates a new state graph
// with states that have exactly the given number of props and maximum throw height
func NewFullGraph(props int, maxHeight Height, multiplex int) *StateGraph {
	// there are many options to construct this graph
	// there would also be many options to filter it
	g := &StateGraph{
		g: graph.NewGraph[string](),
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
	g *graph.Graph[string]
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
	g := graph.NewGraph[string]()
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

// NewStateGraphFromEdges creates a state graph from its edges, each a source
// and a target state: a graph cut down from a full one, as the graph app draws.
func NewStateGraphFromEdges(edges [][2]string) *StateGraph {
	g := graph.NewGraph[string]()
	for _, e := range edges {
		g.AddEdge(e[0], e[1])
	}
	return &StateGraph{g: g}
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
						label = joinThrows(ts)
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
			tss := joinThrows(ts)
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

// ShortestPathVisiting finds a shortest walk from the first of the given
// states to the last that visits all the others on the way.
func (g *StateGraph) ShortestPathVisiting(toVisit []string) ([]string, error) {
	return g.g.ShortestPathVisiting(toVisit)
}
