package siteswap

import (
	"bytes"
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
// another siteswap with the same props. It fails when a beat is out of range,
// the throw at from cannot reach forward to to, or a height would pass
// MaxThrowHeight.
func (s *VanillaSiteswap) Swap(from, to int) (*VanillaSiteswap, error) {
	heights, err := swapHeights(s.heights, from, to)
	if err != nil {
		return nil, err
	}
	return Vanilla(heights...), nil
}

// swapHeights is Swap on bare heights.
func swapHeights(heights []Height, from, to int) ([]Height, error) {
	n := len(heights)
	if from < 0 || from >= n || to < 0 || to >= n {
		return nil, fmt.Errorf("sites %d and %d are not both in a pattern of period %d", from, to, n)
	}
	if from == to {
		return nil, errors.New("pick two different sites")
	}
	d := Height(((to-from)%n + n) % n)
	if heights[from] < d {
		return nil, fmt.Errorf("the throw at site %d is %s, too low to reach %d sites forward", from, heights[from], d)
	}
	if heights[to]+d > MaxThrowHeight {
		return nil, fmt.Errorf("the swap would make a throw higher than %d", MaxThrowHeight)
	}
	res := slices.Clone(heights)
	res[from] = heights[to] + d
	res[to] = heights[from] - d
	return res, nil
}

// Repeat is the pattern juggled k times in a row: the same pattern with k
// times the period.
func (s *VanillaSiteswap) Repeat(k int) *VanillaSiteswap {
	return Vanilla(slices.Repeat(s.heights, k)...)
}

// RotationNormalized is s in its canonical rotation, keeping its period
// (unlike Normalize, which also reduces a repeated pattern).
func (s *VanillaSiteswap) RotationNormalized() (*VanillaSiteswap, error) {
	if err := s.Validate(); err != nil {
		return nil, err
	}
	return s.normalizeRotation(), nil
}

// swapDistance is how far forward the landing site of the throw at from
// moves when it swaps with the one at to, and whether the swap can be done
// without a negative height or one past MaxThrowHeight. It allocates nothing,
// unlike swapHeights, whose error says why not.
func swapDistance(heights []Height, from, to int) (d Height, ok bool) {
	n := len(heights)
	if from == to {
		return 0, false
	}
	d = Height(((to-from)%n + n) % n)
	return d, heights[from] >= d && heights[to]+d <= MaxThrowHeight
}

// forEachSwap calls fn with every pattern one swap from heights, as bare
// heights on the beats the swap left them on. They are valid siteswaps by
// construction, so nothing is validated or rotated (callers that only compare
// patterns use rotationClass, far cheaper than RotationNormalized). The slice
// is reused between calls: fn must copy what it keeps.
func forEachSwap(heights []Height, fn func([]Height)) {
	buf := slices.Clone(heights)
	for from := range heights {
		for to := range heights {
			d, ok := swapDistance(heights, from, to)
			if !ok {
				continue
			}
			buf[from], buf[to] = heights[to]+d, heights[from]-d
			fn(buf)
			buf[from], buf[to] = heights[from], heights[to]
		}
	}
}

// swapNeighbors collects forEachSwap's patterns.
func swapNeighbors(heights []Height) [][]Height {
	var res [][]Height
	forEachSwap(heights, func(h []Height) { res = append(res, slices.Clone(h)) })
	return res
}

// rotationClass identifies a pattern up to rotation: its greatest rotation as
// bytes. It is not the canonical rotation Normalize picks, only a cheap way to
// tell whether two sequences are rotations of each other.
func rotationClass(heights []Height) string {
	best := make([]byte, len(heights))
	for i, h := range heights {
		best[i] = byte(h)
	}
	cur := make([]byte, len(heights))
	for r := 1; r < len(heights); r++ {
		for i := range cur {
			cur[i] = byte(heights[(r+i)%len(heights)])
		}
		if bytes.Compare(cur, best) > 0 {
			best, cur = cur, best
		}
	}
	return string(best)
}

// SwapPath finds the shortest chain of single swaps from start to target,
// both with the same period and props. The patterns on the path are in
// canonical rotation. It returns ErrNoSwapPath when there is none within the
// search cap.
func SwapPath(start, target *VanillaSiteswap) ([]*VanillaSiteswap, error) {
	found, ok := graph.ShortestPath(start.heights, rotationClass(target.heights),
		rotationClass, swapNeighbors, swapSearchLimit)
	if !ok {
		return nil, ErrNoSwapPath
	}
	path := make([]*VanillaSiteswap, len(found))
	for i, heights := range found {
		n, err := Vanilla(heights...).RotationNormalized()
		if err != nil {
			return nil, err
		}
		path[i] = n
	}
	return path, nil
}

// DeriveStep is one move of a derivation: a repeat (Repeat, K times) or a swap
// of the throws at beats From and To.
type DeriveStep struct {
	Repeat   bool
	K        int
	From, To int
	// Before is the pattern the step starts from, Raw the direct result of the
	// move (a rotation of After, with the beats where the move left them) and
	// After the result in canonical rotation.
	Before, Raw, After *VanillaSiteswap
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
		extended, err := current.Repeat(k).RotationNormalized()
		if err != nil {
			return nil, err
		}
		steps = append(steps, DeriveStep{Repeat: true, K: k, Before: current, Raw: current.Repeat(k), After: extended})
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
		raw, err := path[i].Swap(from, to)
		if err != nil {
			return nil, err
		}
		steps = append(steps, DeriveStep{From: from, To: to, Before: path[i], Raw: raw, After: path[i+1]})
	}
	return steps, nil
}

// swapBetween finds a swap turning a into b. It prefers one whose raw result
// is b exactly, falling back to one equal up to rotation.
func swapBetween(a, b *VanillaSiteswap) (from, to int, ok bool) {
	fallback := [2]int{-1, -1}
	for f := range a.heights {
		for t := range a.heights {
			swapped, err := a.Swap(f, t)
			if err != nil {
				continue
			}
			if slices.Equal(swapped.heights, b.heights) {
				return f, t, true
			}
			if fallback[0] < 0 {
				if n, err := swapped.RotationNormalized(); err == nil && slices.Equal(n.heights, b.heights) {
					fallback = [2]int{f, t}
				}
			}
		}
	}
	return fallback[0], fallback[1], fallback[0] >= 0
}
