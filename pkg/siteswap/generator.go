package siteswap

import (
	"cmp"
	"fmt"
	"slices"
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
	allowedHeights []Height
}

// NewGenerator creates a new generator for vanilla siteswaps.
func NewGenerator(props, period int, maxHeight Height) VanillaGenerator {
	heights := make([]Height, 0, maxHeight+1)
	for h := Height(0); h <= maxHeight; h++ {
		heights = append(heights, h)
	}
	return VanillaGenerator{
		Props:          props,
		periodMin:      period,
		periodMax:      period,
		allowedHeights: heights,
	}
}

// WithPeriodRange sets the period range for the generator.
// Only siteswaps with period in [periodMin, periodMax] will be generated.
func (vg VanillaGenerator) WithPeriodRange(periodMin, periodMax int) VanillaGenerator {
	vg.periodMin = periodMin
	vg.periodMax = periodMax
	return vg
}

// WithHeights sets the allowed heights for the generator.
func (vg VanillaGenerator) WithHeights(heights []Height) VanillaGenerator {
	vg.allowedHeights = heights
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
	if vg.periodMax < vg.periodMin {
		return nil, fmt.Errorf("periodMax %d must be greater than or equal to periodMin %d", vg.periodMax, vg.periodMin)
	}
	if vg.allowedHeights == nil {
		return nil, fmt.Errorf("no heights allowed")
	}
	maxHeight := vg.allowedHeights[len(vg.allowedHeights)-1]
	if maxHeight < Height(vg.Props) {
		return nil, fmt.Errorf("cannot juggle with maxHeight %d less than the number of props %d", maxHeight, vg.Props)
	}
	for period := vg.periodMin; period <= vg.periodMax; period++ {
		res = append(res, generate(uint(vg.Props), uint(period), vg.allowedHeights)...)
	}
	return
}

// with fixed period, props, and allowedHeights
// requires len(allowedHeights) > 0
func generate(props, period uint, allowedHeights []Height) (res []*VanillaSiteswap) {
	// generate (almost) permutations recursively, with constraints
	maxHeight := allowedHeights[len(allowedHeights)-1]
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
		for i := range allowedHeights {
			height := allowedHeights[i]
			if height < startHeight || height > min(Height(budget), heightLimit) {
				continue
			}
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
	history := make([]Height, period)
	budget := period * props
	s := Vanilla(make([]Height, period)...)
	var gen func(depth, budget uint, heighLimit Height)
	// todo could make it iteratively even
	gen = func(depth, budget uint, heightLimit Height) {
		if depth >= period {
			if budget != 0 {
				return
			}
			s := Vanilla(history...)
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
		for i := 0; i <= int(maxHeight); i++ {
			height := Height(i)
			if height < startHeight || height > min(Height(budget), heightLimit) {
				continue
			}
			pos := (depth + uint(height)) % period
			if covered[pos] {
				continue
			}
			covered[pos] = true
			prev := s.heights[depth]
			s.heights[depth] = height
			history[depth] = height
			gen(depth+1, budget-uint(height), heightLimit)
			covered[pos] = false
			s.heights[depth] = prev
		}
	}
	gen(0, budget, maxHeight)

	return
}

func enumerateMultiplexStates(props uint, maxHeight Height, multiplex int) (states []multiplexState) {
	// could make it an iterator
	// just enumerating all
	bins := make([]int, int(maxHeight))
	var gen func(props uint)
	gen = func(props uint) {
		if props == 0 {
			m := append(multiplexState{}, bins...)
			states = append(states, m.TrimRight())
			return
		}
		for i := range maxHeight {
			bins[i]++
			if bins[i] <= multiplex {
				gen(props - 1)
			}
			bins[i]--
		}
	}
	gen(props)
	return states
}

// GenerateMultiplex generates all multiplex siteswaps
// Currently it reports multiple rotations of the same siteswap.
func GenerateMultiplex(props, period uint, maxHeight Height, multiplex uint, startState *State) []*Siteswap {
	res := make([]*MultiHandedSiteswap, 0)
	// TODO: there are a lot of different starting states
	// should have a way to prune them early
	if startState != nil {
		res = GenerateMultiplexSequence(*startState, *startState, period, multiplex)
	} else {
		for _, state := range enumerateMultiplexStates(props, maxHeight, int(multiplex)) {
			res = append(res, GenerateMultiplexSequence(state, state, period, multiplex)...)
		}
	}
	swaps := make([]*Siteswap, len(res))
	for i, s := range res {
		swaps[i] = s.Dump()
	}
	// TODO: goal is to avoid generating duplicates in the first place
	slices.SortFunc(swaps, func(a, b *Siteswap) int {
		return cmp.Compare(a.Notation, b.Notation)
	})
	swaps = slices.CompactFunc(swaps, func(a, b *Siteswap) bool {
		return a.Notation == b.Notation
	})
	for _, s := range swaps {
		fmt.Println(s)
	}
	return swaps
}

// GenerateMultiplexSequence implements the matrix picking algorithm from the paper
// Enumerating (multiplex) juggling sequences by Steve Butler and Ron Graham
// This can be used as a brute-force method to count all multiplex siteswaps
// of period n, between states start and end, with at most multiplex m
// This can be used to bootstrap a more efficient recursion to count siteswaps.
// The benefit of this method is that it can also generate the actual siteswaps.
//
// @ requires start.Props() == end.Props()
func GenerateMultiplexSequence(start, end State, period uint, multiplex uint) (res []*MultiHandedSiteswap) {
	props := start.Props()
	if props != end.Props() {
		return nil
	}
	if period == 0 {
		return nil
	}
	n := int(period)
	m := int(multiplex)
	width := m * n
	h := max(start.Len()-n, end.Len())
	height := n + h
	// the matrix A is of size (width x height)
	// we do not explicitly build the matrix, but can instead track which columns have been picked
	// and how many more picks are needed in each row
	// For each period, there is a block of m columns representing all possible throws at that beat
	// A one means this prop is thrown on that beat (row)
	picked := make([]bool, width)
	capacities := make([]int, height)
	// init capacities: how many throws still have to be picked for beat i
	for i := range capacities {
		if i < n {
			capacities[i] = m - start.Get(i)
		} else {
			capacities[i] = end.Get(i-n) - start.Get(i)
		}
	}
	// backtracking approach
	choices := make([][]Height, period)
	var gen func(depth, startWidth int)
	rollingState := make(multiplexState, start.Len())
	for i := range start.Len() {
		rollingState[i] = start.Get(i)
	}
	// startM := rollingState.Clone()
	gen = func(depth, startWidth int) {
		if depth >= height {
			m := Multiplex(choices...)
			res = append(res, m)
			return
		}
		if capacities[depth] <= 0 {
			// advance to next row
			// IDEA stop if we reached at a stricly smaller state
			// collect the state from the back because i'm too stupid to figure out the nice way
			// PROBLEM: the order we pick matters here
			// Currently we can get for 60
			// [ [ ] [ 0 ] ] ->  [ [ 6 ] [ 0 ] ]
			// this would stop but the state is not correct because the first throw is missed
			// I guess we rather have to pick column by column instead of row by row?
			a := 0
			var currentState multiplexState
			for i := len(rollingState) - 1; i >= 0; i-- {
				a += rollingState[i]
				if a >= props {
					currentState = rollingState[i:]
					break
				}
			}
			if CmpState(currentState, start) < 0 {
				// return
			}
			gen(depth+1, 0)
			return
		}

		for i := startWidth; i < width; i++ {
			// in a block of m columns, the heights must be weakly decreasing
			// we only pick a column if it is the first in its block, or if the previous column in its block has been picked
			// for example for m=3 we do not allow | 0 1 1 | as this is already covered by | 1 1 0 |
			// the startWidth ensures that we do not pick the same matrix again in a different order
			// e.g., not the sequence 0|1 -> 1|1 and 1|0 -> 1|1
			block := i / m
			// in the top-right triangle of the matrix, we cannot pick
			if block > depth {
				break
			}
			if !picked[i] && (i%m == 0 || picked[i-1]) {
				picked[i] = true
				choices[block] = append(choices[block], Height(uint(depth-block)))
				rollingState = rollingState.SafeSet(depth, rollingState.Get(depth)+1)
				capacities[depth]--
				// note we must stay in the same row until its capacity is full
				// recurse
				gen(depth, i+1)
				// backtrack, undo the above
				capacities[depth]++
				rollingState = rollingState.SafeSet(depth, rollingState.Get(depth)-1)
				choices[block] = choices[block][:len(choices[block])-1]
				picked[i] = false
			}
		}
	}
	// start the recursion at the top-left corner of the matrix
	gen(0, 0)
	return res
}
