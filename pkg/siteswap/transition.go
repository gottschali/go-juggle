package siteswap

import (
	"fmt"
	"slices"
	"strings"
)

// TransitionPart is a stretch of a PatternTransition's walk.
type TransitionPart struct {
	// Pattern reports whether this is one of the patterns, rather than the
	// throws leading to the next one.
	Pattern bool
	// Start and End are positions in the walk; End is where the part's last
	// throw lands.
	Start, End int
	// Notation is the part's throws, one after the other.
	Notation string
}

// PatternTransition is a siteswap that juggles each of some patterns once and
// the throws that get from one to the next, or for a one-way transition the
// throws from the first pattern to the last by way of the others.
type PatternTransition struct {
	// Walk lists the states in order; a round trip ends where it starts.
	Walk []string
	// Throws has one throw for each step of the walk.
	Throws []string
	// Parts is the patterns and transitions in the order of the walk.
	Parts []TransitionPart
}

// TransitionThrows is how many throws the walk spends outside the patterns.
func (t *PatternTransition) TransitionThrows() int {
	n := 0
	for _, part := range t.Parts {
		if !part.Pattern {
			n += part.End - part.Start
		}
	}
	return n
}

// ShortestPatternTransition finds a shortest siteswap in this graph that
// juggles each of the patterns once. A pattern can be entered at any of its
// states and left where it was entered, so this visits one state of each
// pattern (see graph.ShortestCycleVisitingAny) and has the order of the
// patterns and their rotations follow from that. One way, the walk starts
// with the first pattern and ends after the last, without coming back. It
// errors if a pattern's states or throws are not in the graph.
func (g *StateGraph) ShortestPatternTransition(
	patterns []*VanillaSiteswap, oneWay bool,
) (*PatternTransition, error) {
	// A pattern's state stops where its last prop lands; a graph can pad them
	// to its height.
	ids := make(map[string]string)
	for _, id := range g.Nodes() {
		ids[strings.TrimRight(id, "0")] = id
	}
	cycles := make([][]string, len(patterns))
	for i, p := range patterns {
		for _, st := range p.VStates() {
			id, ok := ids[strings.TrimRight(st.String(), "0")]
			if !ok {
				return nil, fmt.Errorf("%s needs the state %s, which is not in this graph", p, st)
			}
			cycles[i] = append(cycles[i], id)
		}
		for j, from := range cycles[i] {
			to := cycles[i][(j+1)%len(cycles[i])]
			if !slices.Contains(g.g.Neighbors(from), to) {
				return nil, fmt.Errorf("%s needs a throw from %s to %s, which is not in this graph", p, from, to)
			}
		}
	}

	search := g.g.ShortestCycleVisitingAny
	if oneWay {
		search = g.g.ShortestPathVisitingAny
	}
	visit, err := search(cycles)
	if err != nil {
		return nil, err
	}
	// The walk between the patterns, with each pattern's whole cycle spliced
	// in where the walk visits it.
	t := &PatternTransition{Walk: visit.Walk[:1:1]}
	link := func(from, to int) {
		if to > from {
			start := len(t.Walk) - 1
			t.Walk = append(t.Walk, visit.Walk[from+1:to+1]...)
			t.Parts = append(t.Parts, TransitionPart{Start: start, End: len(t.Walk) - 1})
		}
	}
	at := 0
	for _, stop := range visit.Stops {
		link(at, stop.Index)
		at = stop.Index
		cycle := cycles[stop.Group]
		entry := slices.Index(cycle, visit.Walk[at])
		start := len(t.Walk) - 1
		for k := 1; k <= len(cycle); k++ {
			t.Walk = append(t.Walk, cycle[(entry+k)%len(cycle)])
		}
		t.Parts = append(t.Parts, TransitionPart{Pattern: true, Start: start, End: len(t.Walk) - 1})
	}
	link(at, len(visit.Walk)-1)

	t.Throws, err = WalkThrows(t.Walk)
	if err != nil {
		return nil, err
	}
	for i := range t.Parts {
		part := &t.Parts[i]
		part.Notation = strings.Join(t.Throws[part.Start:part.End], "")
	}
	return t, nil
}
