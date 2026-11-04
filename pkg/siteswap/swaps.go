package siteswap

import (
	"errors"
	"fmt"
	"slices"

	"github.com/gottschali/go-juggle/pkg/graph"
)

// The swap algebra of the Siteswap Explorer: vanilla patterns are the nodes of
// a graph whose edges exchange where two throws land ("site swap"), or repeat
// a pattern to change its period. Both moves are reversible.

// swapSearchLimit caps the nodes SwapPath visits before giving up.
const swapSearchLimit = 200_000

// ErrNoSwapPath is returned when no swap path is found within the search cap.
var ErrNoSwapPath = errors.New("no swap path found")

// Swap exchanges where the throws at beats from and to land: the throw at from
// takes over the landing site of the one at to and vice versa, which yields
// another siteswap with the same props. It reports false when the throw at
// from cannot reach forward to to, or a height would pass MaxThrowHeight.
func (s *VanillaSiteswap) Swap(from, to int) (*VanillaSiteswap, bool) {
	n := s.Period()
	if from == to {
		return nil, false
	}
	d := Height(((to-from)%n + n) % n)
	if s.heights[from] < d || s.heights[to]+d > MaxThrowHeight {
		return nil, false
	}
	heights := slices.Clone(s.heights)
	heights[from] = s.heights[to] + d
	heights[to] = s.heights[from] - d
	return Vanilla(heights...), true
}

// Repeat is the pattern juggled k times in a row: the same pattern with k
// times the period.
func (s *VanillaSiteswap) Repeat(k int) *VanillaSiteswap {
	return Vanilla(slices.Repeat(s.heights, k)...)
}

// rotationNormalized is s in its canonical rotation, keeping its period
// (unlike Normalize, which also reduces a repeated pattern).
func (s *VanillaSiteswap) rotationNormalized() (*VanillaSiteswap, error) {
	if err := s.Validate(); err != nil {
		return nil, err
	}
	return s.normalizeRotation(), nil
}

// swapNeighbors are the patterns one swap from s, in canonical rotation.
func (s *VanillaSiteswap) swapNeighbors() []*VanillaSiteswap {
	var res []*VanillaSiteswap
	for from := range s.heights {
		for to := range s.heights {
			swapped, ok := s.Swap(from, to)
			if !ok {
				continue
			}
			if n, err := swapped.rotationNormalized(); err == nil {
				res = append(res, n)
			}
		}
	}
	return res
}

// SwapPath finds the shortest chain of single swaps from start to target,
// both in canonical rotation with the same period and props. It returns
// ErrNoSwapPath when there is none within the search cap.
func SwapPath(start, target *VanillaSiteswap) ([]*VanillaSiteswap, error) {
	path, ok := graph.ShortestPath(start, target.String(),
		(*VanillaSiteswap).String, (*VanillaSiteswap).swapNeighbors, swapSearchLimit)
	if !ok {
		return nil, ErrNoSwapPath
	}
	return path, nil
}

// DeriveStep is one move of a derivation: a repeat (Repeat, K times) or a swap
// of the throws at beats From and To.
type DeriveStep struct {
	Repeat        bool
	K             int
	From, To      int
	Before, After *VanillaSiteswap
}

// DeriveSteps derives target from root as repeat/swap steps: first repeat the
// root to the target's period, then follow the shortest swap path. Both may be
// in any rotation.
func DeriveSteps(target, root *VanillaSiteswap) ([]DeriveStep, error) {
	if err := target.Validate(); err != nil {
		return nil, fmt.Errorf("%s is not a valid siteswap: %w", target, err)
	}
	if err := root.Validate(); err != nil {
		return nil, fmt.Errorf("%s is not a valid siteswap: %w", root, err)
	}
	if target.Props() != root.Props() {
		return nil, fmt.Errorf("%s has %d props; the start pattern has %d", target, target.Props(), root.Props())
	}
	period := target.Period()
	if period%root.Period() != 0 {
		return nil, fmt.Errorf("period %d is not a multiple of the start period %d", period, root.Period())
	}
	goal := target.normalizeRotation()
	current := root.normalizeRotation()
	var steps []DeriveStep
	if k := period / root.Period(); k > 1 {
		extended, err := current.Repeat(k).rotationNormalized()
		if err != nil {
			return nil, err
		}
		steps = append(steps, DeriveStep{Repeat: true, K: k, Before: current, After: extended})
		current = extended
	}
	path, err := SwapPath(current, goal)
	if err != nil {
		return nil, err
	}
	for i := 0; i+1 < len(path); i++ {
		from, to, ok := swapBetween(path[i], path[i+1])
		if !ok {
			return nil, ErrNoSwapPath
		}
		steps = append(steps, DeriveStep{From: from, To: to, Before: path[i], After: path[i+1]})
	}
	return steps, nil
}

// swapBetween finds a swap turning a into b. It prefers one whose raw result
// is b exactly, falling back to one equal up to rotation.
func swapBetween(a, b *VanillaSiteswap) (from, to int, ok bool) {
	fallback := [2]int{-1, -1}
	for f := range a.heights {
		for t := range a.heights {
			swapped, can := a.Swap(f, t)
			if !can {
				continue
			}
			if slices.Equal(swapped.heights, b.heights) {
				return f, t, true
			}
			if fallback[0] < 0 {
				if n, err := swapped.rotationNormalized(); err == nil && slices.Equal(n.heights, b.heights) {
					fallback = [2]int{f, t}
				}
			}
		}
	}
	return fallback[0], fallback[1], fallback[0] >= 0
}
