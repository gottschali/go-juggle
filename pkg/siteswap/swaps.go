package siteswap

import (
	"errors"
	"fmt"
	"slices"
	"strings"
)

// The swap algebra of the Siteswap Explorer: vanilla patterns are the nodes of
// a graph whose edges exchange where two throws land ("site swap"), or repeat
// a pattern to change its period. Both moves are reversible.

// swapSearchLimit caps the nodes SwapPath visits before giving up.
const swapSearchLimit = 200_000

// ErrNoSwapPath is returned when no swap path is found within the search cap.
var ErrNoSwapPath = errors.New("no swap path found")

// siteDistance is the cyclic distance from site from forward to site to.
func siteDistance(period, from, to int) int {
	return ((to-from)%period + period) % period
}

// CanSwapSites reports whether the throws at beats from and to can exchange
// landing sites: the throw at from must reach forward to to, and the heights
// must stay within MaxThrowHeight.
func CanSwapSites(heights []Height, from, to int) bool {
	if from == to {
		return false
	}
	d := siteDistance(len(heights), from, to)
	return int(heights[from]) >= d && int(heights[to])+d <= int(MaxThrowHeight)
}

// SwapSites returns heights with the landing sites of the throws at from and to
// exchanged. It assumes CanSwapSites holds.
func SwapSites(heights []Height, from, to int) []Height {
	d := Height(siteDistance(len(heights), from, to))
	res := slices.Clone(heights)
	res[from] = heights[to] + d
	res[to] = heights[from] - d
	return res
}

// RepeatPattern repeats heights k times, multiplying the period.
func RepeatPattern(heights []Height, k int) []Height {
	res := make([]Height, 0, len(heights)*k)
	for range k {
		res = append(res, heights...)
	}
	return res
}

// CanonicalHeights returns the lexicographically largest rotation of heights,
// the usual way to write a pattern ("531").
func CanonicalHeights(heights []Height) []Height {
	best := heights
	for r := 1; r < len(heights); r++ {
		rotated := append(slices.Clone(heights[r:]), heights[:r]...)
		if slices.Compare(rotated, best) > 0 {
			best = rotated
		}
	}
	return slices.Clone(best)
}

// IsValidHeights reports whether heights is a siteswap: the landing map
// i -> (i+h[i]) mod period is a permutation.
func IsValidHeights(heights []Height) bool {
	n := len(heights)
	if n == 0 {
		return false
	}
	seen := make([]bool, n)
	for i, h := range heights {
		p := (i + int(h)) % n
		if seen[p] {
			return false
		}
		seen[p] = true
	}
	return true
}

func heightsKey(heights []Height) string {
	var b strings.Builder
	for i, h := range heights {
		if i > 0 {
			b.WriteByte(',')
		}
		fmt.Fprint(&b, h)
	}
	return b.String()
}

// EnumeratePatterns returns every valid vanilla pattern with the given ball
// count and period, one canonical rotation each, sorted. It shares the
// generator rather than enumerating on its own.
func EnumeratePatterns(props, period int) ([][]Height, error) {
	found, err := NewGenerator(props, period, MaxThrowHeight).Generate()
	if err != nil {
		return nil, err
	}
	seen := make(map[string]bool, len(found))
	var res [][]Height
	for _, s := range found {
		if s.Period() != period {
			continue
		}
		canon := CanonicalHeights(s.heights)
		if key := heightsKey(canon); !seen[key] {
			seen[key] = true
			res = append(res, canon)
		}
	}
	slices.SortFunc(res, slices.Compare)
	return res, nil
}

// SwapPath is a breadth-first search over canonical patterns joined by single
// swaps. It returns the shortest path from start to target (both canonical, of
// equal period and ball count), or ErrNoSwapPath if none is found within the
// search cap.
func SwapPath(start, target []Height) ([][]Height, error) {
	startKey, targetKey := heightsKey(start), heightsKey(target)
	if startKey == targetKey {
		return [][]Height{start}, nil
	}
	previous := map[string]string{startKey: ""}
	nodes := map[string][]Height{startKey: start}
	queue := [][]Height{start}
	for head := 0; head < len(queue) && len(previous) < swapSearchLimit; head++ {
		node := queue[head]
		nodeKey := heightsKey(node)
		for from := range node {
			for to := range node {
				if !CanSwapSites(node, from, to) {
					continue
				}
				next := CanonicalHeights(SwapSites(node, from, to))
				nextKey := heightsKey(next)
				if _, ok := previous[nextKey]; ok {
					continue
				}
				previous[nextKey] = nodeKey
				nodes[nextKey] = next
				if nextKey == targetKey {
					var path [][]Height
					for k := nextKey; k != ""; k = previous[k] {
						path = append(path, nodes[k])
					}
					slices.Reverse(path)
					return path, nil
				}
				queue = append(queue, next)
			}
		}
	}
	return nil, ErrNoSwapPath
}

// SwapOp is one site swap: the beats whose throws exchange landing sites.
type SwapOp struct {
	From, To int
}

// FindSwapBetween finds a single swap turning canonical a into canonical b. It
// prefers a swap whose raw result equals b, falling back to one equal up to
// rotation. ok is false if there is none.
func FindSwapBetween(a, b []Height) (op SwapOp, ok bool) {
	bKey := heightsKey(b)
	var fallback *SwapOp
	for from := range a {
		for to := range a {
			if !CanSwapSites(a, from, to) {
				continue
			}
			result := SwapSites(a, from, to)
			if slices.Equal(result, b) {
				return SwapOp{from, to}, true
			}
			if fallback == nil && heightsKey(CanonicalHeights(result)) == bKey {
				fallback = &SwapOp{from, to}
			}
		}
	}
	if fallback == nil {
		return SwapOp{}, false
	}
	return *fallback, true
}

// DeriveStep is one move of a derivation: a repeat (Repeat, K times) or a swap
// of the throws at beats From and To.
type DeriveStep struct {
	Repeat        bool
	K             int
	From, To      int
	Before, After []Height
}

// DeriveSteps derives target from root as repeat/swap steps: first repeat the
// root to the target's period, then follow the shortest swap path. Both inputs
// may be in any rotation.
func DeriveSteps(target, root []Height) ([]DeriveStep, error) {
	goal := CanonicalHeights(target)
	if !IsValidHeights(goal) {
		return nil, fmt.Errorf("%s is not a valid siteswap", heightsKey(goal))
	}
	if !IsValidHeights(root) {
		return nil, errors.New("the start pattern is not a valid siteswap")
	}
	goalBalls, rootBalls := heightsBalls(goal), heightsBalls(root)
	if goalBalls != rootBalls {
		return nil, fmt.Errorf("%s has %d balls; the start pattern has %d",
			heightsKey(goal), goalBalls, rootBalls)
	}
	period := len(goal)
	if period%len(root) != 0 {
		return nil, fmt.Errorf("period %d is not a multiple of the start period %d", period, len(root))
	}
	var steps []DeriveStep
	current := CanonicalHeights(root)
	if period != len(root) {
		k := period / len(root)
		extended := CanonicalHeights(RepeatPattern(current, k))
		steps = append(steps, DeriveStep{Repeat: true, K: k, Before: current, After: extended})
		current = extended
	}
	path, err := SwapPath(current, goal)
	if err != nil {
		return nil, err
	}
	for i := 0; i+1 < len(path); i++ {
		op, ok := FindSwapBetween(path[i], path[i+1])
		if !ok {
			return nil, ErrNoSwapPath
		}
		steps = append(steps, DeriveStep{From: op.From, To: op.To, Before: path[i], After: path[i+1]})
	}
	return steps, nil
}

// heightsBalls is the ball count of a valid pattern: the average height.
func heightsBalls(heights []Height) int {
	total := 0
	for _, h := range heights {
		total += int(h)
	}
	return total / len(heights)
}
