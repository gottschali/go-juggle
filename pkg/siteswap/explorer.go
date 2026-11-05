package siteswap

import (
	"cmp"
	"slices"
)

// The pattern graph of the Siteswap Explorer: canonical patterns joined by
// site swaps and repeats.

const (
	// FillPeriodCap is the longest period FillPatternGraph goes up to.
	FillPeriodCap = 6
	// fillWorkLimit skips a period whose search space is larger than this.
	fillWorkLimit = 400_000
)

// PatternEdgeKind says how two patterns are joined.
type PatternEdgeKind string

const (
	// SwapEdge joins patterns one site swap apart.
	SwapEdge PatternEdgeKind = "swap"
	// RepeatEdge joins a pattern and its repetition.
	RepeatEdge PatternEdgeKind = "repeat"
)

// PatternEdge is an undirected edge, stored once with A < B.
type PatternEdge struct {
	A, B string
	Kind PatternEdgeKind
}

// PatternGraph is a set of patterns, as canonical notations, and the edges
// between them.
type PatternGraph struct {
	Nodes []string
	Edges []PatternEdge
	// SkippedPeriods are the periods left out because their search space was
	// too large.
	SkippedPeriods []int
	// Cap is the highest period that was filled.
	Cap int
}

// FillPatternGraph completes a graph: it adds every pattern with root's props
// and a period that is a multiple of root's, up to FillPeriodCap (or the
// longest period in present), then connects all swap and repeat neighbours.
// present are the patterns already in the graph, in any rotation.
func FillPatternGraph(root *VanillaSiteswap, present []*VanillaSiteswap) (*PatternGraph, error) {
	nodes := map[string]*VanillaSiteswap{}
	maxPeriod := root.Period()
	for _, p := range present {
		n, err := p.RotationNormalized()
		if err != nil {
			return nil, err
		}
		nodes[n.String()] = n
		maxPeriod = max(maxPeriod, n.Period())
	}
	g := &PatternGraph{Cap: min(maxPeriod, FillPeriodCap)}
	rootPeriod, props := root.Period(), root.Props()
	for period := rootPeriod; period <= g.Cap; period += rootPeriod {
		if choose(props*period+period-1, period-1) > fillWorkLimit {
			g.SkippedPeriods = append(g.SkippedPeriods, period)
			continue
		}
		found, err := NewGenerator(props, period, MaxThrowHeight).Generate()
		if err != nil {
			return nil, err
		}
		for _, s := range found {
			nodes[s.String()] = s
		}
	}

	edges := map[PatternEdge]bool{}
	add := func(a, b string, kind PatternEdgeKind) {
		if a == b {
			return
		}
		if a > b {
			a, b = b, a
		}
		edges[PatternEdge{a, b, kind}] = true
	}
	// Neighbours are compared by rotationClass rather than normalized one by one.
	byKey := make(map[string]string, len(nodes))
	for name, node := range nodes {
		byKey[rotationClass(node.heights)] = name
	}
	for name, node := range nodes {
		forEachSwap(node.heights, func(n []Height) {
			if other, ok := byKey[rotationClass(n)]; ok {
				add(name, other, SwapEdge)
			}
		})
		for k := 2; node.Period()*k <= g.Cap; k++ {
			if other, ok := byKey[rotationClass(slices.Repeat(node.heights, k))]; ok {
				add(name, other, RepeatEdge)
			}
		}
	}

	for _, n := range nodes {
		g.Nodes = append(g.Nodes, n.String())
	}
	slices.SortFunc(g.Nodes, func(a, b string) int {
		return cmp.Or(cmp.Compare(len(a), len(b)), cmp.Compare(a, b))
	})
	for e := range edges {
		g.Edges = append(g.Edges, e)
	}
	slices.SortFunc(g.Edges, func(x, y PatternEdge) int {
		return cmp.Or(cmp.Compare(x.A, y.A), cmp.Compare(x.B, y.B), cmp.Compare(x.Kind, y.Kind))
	})
	return g, nil
}
