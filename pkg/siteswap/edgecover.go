package siteswap

import (
	"fmt"
	"strings"

	"github.com/gottschali/go-juggle/pkg/graph"
)

// ShortestClosedEdgeCover finds a shortest closed walk from start through
// every transition of the state graph: a siteswap that performs each of them.
func (g *StateGraph) ShortestClosedEdgeCover(start string) (graph.EdgeCover[string], error) {
	return g.g.ShortestClosedEdgeCover(start)
}

// ShortestOpenEdgeCover finds a shortest walk through every transition of
// the state graph, starting and ending in whichever states are best.
func (g *StateGraph) ShortestOpenEdgeCover() (graph.EdgeCover[string], error) {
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

// RandomWalk makes a random walk of the given number of steps through the
// state graph from start; a closed one ends there again, and every closed
// walk of that length is equally likely. See graph.Graph.RandomWalk.
func (g *StateGraph) RandomWalk(start string, steps int, closed bool, rnd func() float64) ([]string, error) {
	return g.g.RandomWalk(start, steps, closed, rnd)
}

// RandomExcursion takes random throws through the state graph from start
// until it is back there, giving up after maxSteps. See
// graph.Graph.RandomExcursion.
func (g *StateGraph) RandomExcursion(start string, maxSteps int, rnd func() float64) ([]string, error) {
	return g.g.RandomExcursion(start, maxSteps, rnd)
}
