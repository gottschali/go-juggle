package graph

import (
	"errors"
	"fmt"
)

// ErrNoWalk is why a random walk could not be made: there is no walk of that
// length from the start, or none that comes back to it.
var ErrNoWalk = errors.New("no such walk")

// RandomWalk makes a random walk of the given number of steps from start. It
// returns steps+1 nodes, start first. rnd returns a number in [0, 1).
//
// An open walk takes a random edge out of every node it reaches, which costs
// O(steps) and fails (ErrNoWalk) only on a node without edges.
//
// A closed walk has to end at start after exactly that many steps, which a
// random edge each time would miss most of the time, or paint itself into a
// corner. So it is counted first: ways[k][v] is the number of walks of k steps
// from v back to start, and at a node with k steps left an edge to w is taken
// with probability ways[k-1][w] / (the same summed over the edges out of the
// node). Every closed walk of that length is then equally likely, an edge
// listed twice counting twice. This is O(steps · edges) time and
// O(steps · nodes) memory.
func (g *Graph[T]) RandomWalk(start T, steps int, closed bool, rnd func() float64) ([]T, error) {
	if steps < 1 {
		return nil, fmt.Errorf("a walk needs at least one step, got %d", steps)
	}
	from, ok := g.labels[start]
	if !ok {
		return nil, fmt.Errorf("%w: the graph has no node %v", ErrNoWalk, start)
	}
	var ways [][]float64
	if closed {
		ways = g.closedWalkCounts(from, steps)
		if ways[steps][from] == 0 {
			return nil, fmt.Errorf("%w: no closed walk of %d steps from %v", ErrNoWalk, steps, start)
		}
	}

	walk := make([]T, 0, steps+1)
	walk = append(walk, start)
	at := from
	for left := steps; left > 0; left-- {
		out := g.edges[at]
		if len(out) == 0 {
			return nil, fmt.Errorf("%w: %v has no edge out after %d steps", ErrNoWalk, g.inverseLabels[at], steps-left)
		}
		var next T
		if closed {
			next = pickWeighted(out, rnd(), func(t T) float64 { return ways[left-1][g.labels[t]] })
		} else {
			next = out[int(rnd()*float64(len(out)))%len(out)]
		}
		walk = append(walk, next)
		at = g.labels[next]
	}
	return walk, nil
}

// closedWalkCounts is ways[k][v], the number of walks of k steps from v to
// the node to. Each row is scaled to a largest entry of 1: only the ratios
// within a row are ever used, and the unscaled counts overflow for long
// walks through a graph with many edges.
func (g *Graph[T]) closedWalkCounts(to, steps int) [][]float64 {
	n := g.currentLabel
	ways := make([][]float64, steps+1)
	ways[0] = make([]float64, n)
	ways[0][to] = 1
	for k := 1; k <= steps; k++ {
		row := make([]float64, n)
		top := 0.0
		for v := range n {
			for _, w := range g.edges[v] {
				row[v] += ways[k-1][g.labels[w]]
			}
			top = max(top, row[v])
		}
		if top > 0 {
			for v := range row {
				row[v] /= top
			}
		}
		ways[k] = row
	}
	return ways
}

// pickWeighted chooses one of the options with probability proportional to
// its weight, given a uniform number u in [0, 1). The weights are not all 0.
func pickWeighted[T any](options []T, u float64, weight func(T) float64) T {
	total := 0.0
	for _, o := range options {
		total += weight(o)
	}
	target := u * total
	last := options[0]
	for _, o := range options {
		w := weight(o)
		if w == 0 {
			continue
		}
		last = o
		if target < w {
			return o
		}
		target -= w
	}
	return last // rounding left a sliver of target over
}

// RandomExcursion takes a random edge out of every node, from start, until
// the walk is back at start, and returns it (start first and last). The walk
// is as long as chance makes it, so it gives up with ErrNoWalk after maxSteps
// steps: how long a return takes depends on the graph, and on a big one it
// can take very long. rnd returns a number in [0, 1).
func (g *Graph[T]) RandomExcursion(start T, maxSteps int, rnd func() float64) ([]T, error) {
	at, ok := g.labels[start]
	if !ok {
		return nil, fmt.Errorf("%w: the graph has no node %v", ErrNoWalk, start)
	}
	home := at
	walk := []T{start}
	for len(walk) <= maxSteps {
		out := g.edges[at]
		if len(out) == 0 {
			return nil, fmt.Errorf("%w: %v has no edge out after %d steps", ErrNoWalk, g.inverseLabels[at], len(walk)-1)
		}
		next := out[int(rnd()*float64(len(out)))%len(out)]
		walk = append(walk, next)
		if at = g.labels[next]; at == home {
			return walk, nil
		}
	}
	return nil, fmt.Errorf("%w: not back at %v after %d steps", ErrNoWalk, start, maxSteps)
}
