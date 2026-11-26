package siteswapsvc

import (
	"errors"
	"fmt"
	"strconv"
	"strings"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// maxEdgeCoverStates caps the graph EdgeCoverBounded covers. An edge cover
// solves a min-cost flow over the graph's unbalanced states, which grows
// faster than building the graph (6 props up to height 12, 924 states,
// takes about 0.1s), so its cap is below maxGraphStates.
const maxEdgeCoverStates = 1000

// maxTransitionPatterns caps the patterns one transition joins: the search
// tries every order of them.
const maxTransitionPatterns = 8

// EdgeCoverParams are the state graph an edge cover walks, and where.
type EdgeCoverParams struct {
	Props     string
	Height    string
	Multiplex string
	// Start is the state a closed walk starts at; empty for the ground state.
	Start string
	// Open lets the walk start and end in any state.
	Open bool
}

// edgeCoverGraph parses p into the full state graph it names.
func edgeCoverGraph(p EdgeCoverParams) (props int, height siteswap.Height, multiplex int, err error) {
	props, err = parseNonNegative(p.Props)
	if err != nil {
		return 0, 0, 0, fmt.Errorf("invalid props: %w", err)
	}
	height, err = parseHeight(p.Height)
	if err != nil {
		return 0, 0, 0, fmt.Errorf("invalid height: %w", err)
	}
	multiplex = 1
	if p.Multiplex != "" {
		multiplex, err = strconv.Atoi(strings.TrimSpace(p.Multiplex))
		if err != nil || multiplex < 1 {
			return 0, 0, 0, fmt.Errorf("invalid multiplex: %s", p.Multiplex)
		}
	}
	return props, height, multiplex, nil
}

// EdgeCover finds a shortest walk through every transition of the full
// state graph: the directed Chinese Postman Problem. A closed walk starts at
// p.Start, or the ground state, and its throws are a siteswap.
func (s *SiteswapService) EdgeCover(p EdgeCoverParams) (*GraphWalk, error) {
	props, height, multiplex, err := edgeCoverGraph(p)
	if err != nil {
		return nil, err
	}
	return coverFullGraph(props, height, multiplex, p)
}

// EdgeCoverBounded is EdgeCover with a cap on the size of the graph, for
// the HTTP API. See maxEdgeCoverStates.
func (s *SiteswapService) EdgeCoverBounded(p EdgeCoverParams) (*GraphWalk, error) {
	props, height, multiplex, err := edgeCoverGraph(p)
	if err != nil {
		return nil, err
	}
	if states := siteswap.NumStates(props, height) * multiplex; states > maxEdgeCoverStates {
		return nil, fmt.Errorf("%w: %d props and height %d give %d states, an edge cover takes at most %d",
			ErrGraphTooLarge, props, int(height), states, maxEdgeCoverStates)
	}
	return coverFullGraph(props, height, multiplex, p)
}

func coverFullGraph(props int, height siteswap.Height, multiplex int, p EdgeCoverParams) (*GraphWalk, error) {
	g := siteswap.NewFullGraph(props, height, multiplex)
	if len(g.Nodes()) == 0 {
		return nil, errors.New("the graph has no states")
	}
	start := p.Start
	if !p.Open && start == "" {
		start = strings.Repeat("1", props)
	}
	return edgeCover(g, p.Open, start)
}

// Transition finds a shortest siteswap that juggles each of the patterns
// once, in whichever order and from whichever of their states take the
// fewest throws between them. One way, it goes from the first pattern to
// the last instead of coming back.
func (s *SiteswapService) Transition(patterns []string, oneWay bool) (*GraphWalk, error) {
	return s.transition(patterns, oneWay, false)
}

// TransitionBounded is Transition with caps on the patterns and the graph
// searched, for the HTTP API.
func (s *SiteswapService) TransitionBounded(patterns []string, oneWay bool) (*GraphWalk, error) {
	return s.transition(patterns, oneWay, true)
}

func (s *SiteswapService) transition(patterns []string, oneWay, bounded bool) (*GraphWalk, error) {
	if len(patterns) == 0 {
		return nil, errors.New("give at least one pattern")
	}
	if bounded && len(patterns) > maxTransitionPatterns {
		return nil, fmt.Errorf("at most %d patterns at once", maxTransitionPatterns)
	}
	vanilla, err := parseVanillaPatterns(patterns)
	if err != nil {
		return nil, err
	}
	props := vanilla[0].Props()
	height := siteswap.Height(0)
	for _, v := range vanilla {
		if v.Props() != props {
			return nil, errors.New("all patterns must have the same number of props")
		}
		height = max(height, v.Height())
	}
	if bounded {
		if err := checkGraphSize(props, height, 1); err != nil {
			return nil, err
		}
	}
	return patternTransition(siteswap.NewFullGraph(props, height, 1), vanilla, oneWay)
}

// parseHeight reads a throw height as a number, 10, or a throw, a.
func parseHeight(s string) (siteswap.Height, error) {
	if n, err := strconv.Atoi(strings.TrimSpace(s)); err == nil {
		if n < 0 {
			return 0, fmt.Errorf("must not be negative: %d", n)
		}
		return siteswap.Height(n), nil
	}
	return siteswap.ParseHeight(s)
}
