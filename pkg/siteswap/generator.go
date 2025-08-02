package siteswap

import (
	"fmt"
)

// - Graph based
//   - could go BFS from ground state (or any state even)
//   - must keep track of visited states to avoid cycles and the throw history
// 	   maybe should have a factory to build from states

// VanillaGenerator represents the options for generating vanilla siteswaps
type VanillaGenerator struct {
	Props          int
	periodMin      int
	periodMax      int
	MaxHeight      Height
	excludeHeights []Height
}

// NewGenerator creates a new generator for vanilla siteswaps.
func NewGenerator(props, period int, maxHeight Height) VanillaGenerator {
	return VanillaGenerator{
		Props:     props,
		periodMin: period,
		periodMax: period,
		MaxHeight: maxHeight,
	}
}

// WithPeriodRange sets the period range for the generator.
// Only siteswaps with period in [periodMin, periodMax] will be generated.
func (vg VanillaGenerator) WithPeriodRange(periodMin, periodMax int) VanillaGenerator {
	vg.periodMin = periodMin
	vg.periodMax = periodMax
	return vg
}

// WithExcludeHeights allows excluding specific heights from the generated siteswaps.
func (vg VanillaGenerator) WithExcludeHeights(heights []Height) VanillaGenerator {
	vg.excludeHeights = heights
	return vg
}

// Generate generates vanilla siteswaps for the given number of props, period, and maximum height.
// For siteswaps that are equal up to rotation, it will only return one representative.
// The siteswaps are returned in ascending order of their string representation.
func (vg VanillaGenerator) Generate() (res []*VanillaSiteswap, err error) {
	if vg.Props < 1 {
		return nil, fmt.Errorf("props must be at least 1, got %d", vg.Props)
	}
	if vg.periodMin < 1 {
		return nil, fmt.Errorf("period must be at least 1, got %d", vg.periodMin)
	}
	if vg.MaxHeight < Height(vg.Props) {
		return nil, fmt.Errorf("cannot juggle with maxHeight %d less than the number of props %d", vg.MaxHeight, vg.Props)
	}
	if vg.periodMax < vg.periodMin {
		return nil, fmt.Errorf("periodMax %d must be greater than or equal to periodMin %d", vg.periodMax, vg.periodMin)
	}
	for period := vg.periodMin; period <= vg.periodMax; period++ {
		res = append(res, generate(uint(vg.Props), uint(period), vg.MaxHeight)...)
	}
	return
}

// with fixed period, props, and maxHeight
func generate(props, period uint, maxHeight Height) (res []*VanillaSiteswap) {
	// generate (almost) permutations recursively, with constraints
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
	return res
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
