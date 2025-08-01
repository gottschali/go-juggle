package siteswap

import (
	"fmt"
)

// - Graph based
//   - could go BFS from ground state (or any state even)
//   - must keep track of visited states to avoid cycles and the throw history
// 	   maybe should have a factory to build from states

// generate (almost) permutations recursively, with constraints

// Generate generates vanilla siteswaps for the given number of props, period, and maximum height.
// For siteswaps that are equal up to rotation, it will only return one representative.
// The siteswaps are returned in ascending order of their string representation.
func Generate(props, period uint, maxHeight Height) (res []*VanillaSiteswap, err error) {
	if props < 1 {
		return nil, fmt.Errorf("props must be at least 1, got %d", props)
	}
	if period < 1 {
		return nil, fmt.Errorf("period must be at least 1, got %d", period)
	}
	if uint(maxHeight) < props {
		return nil, fmt.Errorf("cannot juggle with maxHeight %d less than the number of props %d", maxHeight, props)
	}
	var gen func(depth, budget uint, covered []bool, history []Height, heighLimit Height)
	gen = func(depth, budget uint, covered []bool, history []Height, heightLimit Height) {
		if depth >= period {
			if budget != 0 {
				return
			}
			s := Vanilla(history...)
			if ok, _ := s.isRotationNormalized(); !ok {
				return
			}
			res = append(res, s)
			return
		}
		startHeight := Height(0)
		// this avoids searching siteswaps that could surely be rotated
		if depth == 0 {
			startHeight = Height(props)
		}
		// this can avoid generating 450 and only find the rotation 504
		if depth == 1 {
			heightLimit = history[0]
		}
		for height := startHeight; height <= min(Height(budget), heightLimit); height++ {
			pos := (depth + uint(height)) % period
			if covered[pos] {
				continue
			}
			covered[pos] = true
			newHistory := append([]Height{}, history...)
			newHistory = append(newHistory, height)
			gen(depth+1, budget-uint(height), covered, newHistory, heightLimit)
			covered[pos] = false
		}
	}

	covered := make([]bool, period)
	history := make([]Height, 0, period)
	budget := period * props
	gen(0, budget, covered, history, maxHeight)

	return
}

// generateNum calculcates the number of vanilla siteswaps for the given number of props, period, and maximum height.
// this avoids allocating memory for the siteswaps themselves, but only counts them.
// TODO: could refactor with the above as an iterator?
// By the combinatioral observation (Number of necklaces of sets of beads containing a total of n beads.)
// can use the direct formula
func generateNum(props, period uint, maxHeight Height) (num int) {
	if props < 1 {
		return 0
	}
	if period < 1 {
		return 0
	}
	if uint(maxHeight) < props {
		return 0
	}
	covered := make([]bool, period)
	budget := period * props
	s := Vanilla(make([]Height, period)...)
	var gen func(depth, budget uint, heighLimit Height)
	// todo could make it iteratively even
	gen = func(depth, budget uint, heightLimit Height) {
		if depth >= period {
			if budget != 0 {
				return
			}
			if ok, _ := s.isRotationNormalized(); !ok {
				return
			}
			num++
			return
		}
		startHeight := Height(0)
		// this avoids searching siteswaps that could surely be rotated
		if depth == 0 {
			startHeight = Height(props)
		}
		// this can avoid generating 450 and only find the rotation 504
		if depth == 1 {
			heightLimit = s.heights[0]
		}
		for height := startHeight; height <= min(Height(budget), heightLimit); height++ {
			pos := (depth + uint(height)) % period
			if covered[pos] {
				continue
			}
			covered[pos] = true
			prev := s.heights[depth]
			s.heights[depth] = height
			gen(depth+1, budget-uint(height), heightLimit)
			covered[pos] = false
			s.heights[depth] = prev
		}
	}
	gen(0, budget, maxHeight)

	return
}
