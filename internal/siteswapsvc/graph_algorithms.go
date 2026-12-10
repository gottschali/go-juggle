package siteswapsvc

import (
	"errors"
	"fmt"
	"math/rand"
	"slices"
	"strings"

	"github.com/gottschali/go-juggle/pkg/graph"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// GraphLink is one edge of a state graph, as a client has drawn it. The graph
// algorithms take the graph that way, so they run on what the client shows: a
// neighbourhood of a state, or the graph without some throw heights.
type GraphLink struct {
	Source string `json:"source"`
	Target string `json:"target"`
}

// GraphWalkPart is a stretch of a GraphWalk.
type GraphWalkPart struct {
	Kind     string `json:"kind" enum:"pattern,transition" doc:"One of the given patterns, or the throws leading to the next one"`
	Notation string `json:"notation" doc:"The part's throws"`
	Start    int    `json:"start" doc:"Position in the walk where the part starts"`
	End      int    `json:"end" doc:"Position in the walk where the part ends"`
}

// GraphWalk is the result of a graph algorithm: a walk through the state graph.
type GraphWalk struct {
	Walk     []string        `json:"walk" doc:"The states in order; a closed walk ends where it starts"`
	Throws   []string        `json:"throws" doc:"The throw of each step of the walk"`
	Closed   bool            `json:"closed" doc:"Whether the walk ends where it starts, so its throws are a siteswap"`
	Pattern  string          `json:"pattern,omitempty" doc:"The throws as one siteswap, for a closed walk"`
	Repeated int             `json:"repeated" doc:"For an edge cover, the steps beyond the graph's transitions"`
	Parts    []GraphWalkPart `json:"parts,omitempty" doc:"For a transition between patterns, the patterns and the throws between them"`
}

func stateGraphOfLinks(links []GraphLink) *siteswap.StateGraph {
	edges := make([][2]string, len(links))
	for i, l := range links {
		edges[i] = [2]string{l.Source, l.Target}
	}
	return siteswap.NewStateGraphFromEdges(edges)
}

func newGraphWalk(walk, throws []string) *GraphWalk {
	res := &GraphWalk{Walk: walk, Throws: throws, Closed: walk[0] == walk[len(walk)-1]}
	if res.Closed {
		res.Pattern = strings.Join(throws, "")
	}
	return res
}

// GraphEdgeCover finds a shortest walk through every transition of the graph.
// An open walk starts and ends wherever is best; a closed one starts at start,
// or with no start at the state with the most props landing soonest (the
// ground state, when the graph has it).
func (s *SiteswapService) GraphEdgeCover(links []GraphLink, open bool, start string) (*GraphWalk, error) {
	g := stateGraphOfLinks(links)
	if len(links) == 0 {
		return nil, errors.New("the graph has no transitions")
	}
	if !open && start == "" {
		start = slices.Max(g.Nodes())
	}
	return edgeCover(g, open, start)
}

// edgeCover is a shortest walk through every transition of g: open, or
// closed from start.
func edgeCover(g *siteswap.StateGraph, open bool, start string) (*GraphWalk, error) {
	var cover graph.EdgeCover[string]
	var err error
	if open {
		cover, err = g.ShortestOpenEdgeCover()
	} else {
		cover, err = g.ShortestClosedEdgeCover(start)
	}
	if errors.Is(err, graph.ErrNotStronglyConnected) {
		return nil, errors.New("some states of this graph cannot get back to the others, so no walk takes every transition")
	}
	if err != nil {
		return nil, err
	}
	throws, err := siteswap.WalkThrows(cover.Walk)
	if err != nil {
		return nil, err
	}
	res := newGraphWalk(cover.Walk, throws)
	res.Repeated = cover.Repeated()
	return res, nil
}

// maxRandomWalkSteps bounds a random walk. A closed one counts the walks
// that remain at every step, which takes memory for each step and node.
const maxRandomWalkSteps = 200

// GraphRandomWalk makes a random walk of the given number of steps through
// the graph. A closed one starts at start (or, with no start, at the state
// with the most props landing soonest, the ground state when the graph has
// it) and comes back to it, so its throws are a random siteswap; every closed
// walk of that length is equally likely. An open walk starts at start and
// takes a random throw each step. A closed walk of 0 steps has no length of
// its own: it takes random throws until it is back at start, as chance has it
// (and gives up after maxRandomWalkSteps).
func (s *SiteswapService) GraphRandomWalk(links []GraphLink, steps int, open bool, start string) (*GraphWalk, error) {
	if len(links) == 0 {
		return nil, errors.New("the graph has no transitions")
	}
	untilBack := steps == 0 && !open
	if !untilBack && (steps < 1 || steps > maxRandomWalkSteps) {
		return nil, fmt.Errorf("a random walk takes between 1 and %d steps, not %d", maxRandomWalkSteps, steps)
	}
	g := stateGraphOfLinks(links)
	if start == "" {
		start = slices.Max(g.Nodes())
	}
	var walk []string
	var err error
	if untilBack {
		walk, err = g.RandomExcursion(start, maxRandomWalkSteps, rand.Float64)
	} else {
		walk, err = g.RandomWalk(start, steps, !open, rand.Float64)
	}
	if errors.Is(err, graph.ErrNoWalk) {
		return nil, fmt.Errorf("%w; run it again, or try another length or start", err)
	}
	if err != nil {
		return nil, err
	}
	throws, err := siteswap.WalkThrows(walk)
	if err != nil {
		return nil, err
	}
	return newGraphWalk(walk, throws), nil
}

// GraphTransition finds a shortest closed walk through the graph that visits
// the given states, or juggles each of the given patterns once. Exactly one of
// them is given. One way, the walk goes from the first to the last instead of
// coming back.
func (s *SiteswapService) GraphTransition(
	links []GraphLink, states, patterns []string, oneWay bool,
) (*GraphWalk, error) {
	g := stateGraphOfLinks(links)
	if len(patterns) == 0 {
		visit := g.ShortestCycleVisiting
		if oneWay {
			visit = g.ShortestPathVisiting
		}
		walk, err := visit(states)
		if err != nil {
			return nil, visitError(err)
		}
		throws, err := siteswap.WalkThrows(walk)
		if err != nil {
			return nil, err
		}
		return newGraphWalk(walk, throws), nil
	}

	vanilla, err := parseVanillaPatterns(patterns)
	if err != nil {
		return nil, err
	}
	return patternTransition(g, vanilla, oneWay)
}

func parseVanillaPatterns(patterns []string) ([]*siteswap.VanillaSiteswap, error) {
	vanilla := make([]*siteswap.VanillaSiteswap, len(patterns))
	for i, p := range patterns {
		v, err := siteswap.NewVanilla(p)
		if err != nil {
			return nil, fmt.Errorf("invalid pattern %s: %w", p, err)
		}
		vanilla[i] = v
	}
	return vanilla, nil
}

// patternTransition is a shortest walk through g that juggles each of the
// patterns once: closed, or one way from the first to the last.
func patternTransition(g *siteswap.StateGraph, vanilla []*siteswap.VanillaSiteswap, oneWay bool) (*GraphWalk, error) {
	t, err := g.ShortestPatternTransition(vanilla, oneWay)
	if err != nil {
		return nil, visitError(err)
	}
	res := newGraphWalk(t.Walk, t.Throws)
	for _, part := range t.Parts {
		kind := "transition"
		if part.Pattern {
			kind = "pattern"
		}
		res.Parts = append(res.Parts, GraphWalkPart{Kind: kind, Notation: part.Notation, Start: part.Start, End: part.End})
	}
	return res, nil
}

func visitError(err error) error {
	if errors.Is(err, graph.ErrTooManyToVisit) {
		return errors.New("that is too many to search through at once: choose fewer")
	}
	return err
}
