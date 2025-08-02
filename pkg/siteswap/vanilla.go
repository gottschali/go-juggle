package siteswap

import (
	"fmt"
	"iter"
	"slices"
	"strings"
)

// VanillaSiteswap implements the Siteswap interface
type VanillaSiteswap struct {
	// there is exactly one throw per beat
	// everything could be done by a single hand
	// we can drop any throw related information
	heights []Height
	props   int
	states  []vanillaState
}

// String returns a string representation of the siteswap.
func (s *VanillaSiteswap) String() string {
	sb := &strings.Builder{}
	for _, h := range s.heights {
		sb.WriteString(h.String())
	}
	return sb.String()
}

// Len returns the number of beats in the siteswap.
func (s *VanillaSiteswap) Len() int {
	return len(s.heights)
}

// Height returns the maximum height of the siteswap.
func (s *VanillaSiteswap) Height() Height {
	return slices.Max(s.heights)
}

// Jugglers returns the number of jugglers in the siteswap, which is always 1 for a vanilla siteswap.
func (s *VanillaSiteswap) Jugglers() int {
	return 1
}

// Props returns the number of props in the siteswap, which is the average height of the throws.
func (s *VanillaSiteswap) Props() int {
	return s.props
}

// Period returns the period of the siteswap, which is the number of unique states.
// if normalized then Period() = Len()
func (s *VanillaSiteswap) Period() int {
	return len(s.states)
}

// Excited returns true if the siteswap is excited
func (s *VanillaSiteswap) Excited() bool {
	gs := groundState(uint(s.props))
	for st := range s.States() {
		if st == gs {
			return false
		}
	}
	return true
}

// Prime returns true if the siteswap is prime, meaning it has no duplicate states.
func (s *VanillaSiteswap) Prime() bool {
	visited := make(map[State]struct{}, s.Period())
	for st := range s.States() {
		if _, ok := visited[st]; ok {
			// found a duplicate state, not prime
			return false
		}
		visited[st] = struct{}{}
	}
	return true
}

// States returns an iterator over the states of the siteswap.
func (s *VanillaSiteswap) States() iter.Seq[State] {
	if len(s.states) == 0 {
		initialState := s.initializeState()
		states, _ := s.iterate(initialState)
		s.states = states
	}
	return func(yield func(State) bool) {
		for _, st := range s.states {
			if !yield(st) {
				return
			}
		}
	}
}

// minimal common initialization
func (s *VanillaSiteswap) init() {
	if s.Len() > 0 {
		heightsSum := int(Sum(s.heights))
		s.props = heightsSum / s.Len()
	}
}

// Valid checks if the siteswap is valid.
func (s *VanillaSiteswap) Valid() error {
	s.init()
	covered := make([]int, s.Len())
	for i, h := range s.heights {
		covered[(i+int(h))%s.Len()]++
	}
	for i, c := range covered {
		if c > 1 {
			return fmt.Errorf("invalid siteswap: multiple throws in one beat at position %d with height %d", i, c)
		}
		if c == 0 {
			return fmt.Errorf("invalid siteswap: no throw in one beat at position %d", i)
		}
	}
	initialState := s.initializeState()
	states, err := s.iterate(initialState)
	if err != nil {
		return fmt.Errorf("states error: %w", err)
	}
	s.states = states
	// Maybe Normalize
	// 33 -> 3
	// 531531531 -> 531
	// if s.Period() != s.Len() {
	// 	s.heights = slices.Clone(s.heights[:s.Period()])
	// }
	return nil
}

// initializeState initializes the state of the siteswap.
func (s *VanillaSiteswap) initializeState() vanillaState {
	st := vanillaState(0)
	thrown := 0
	l := s.Len()
	lowerGuard := -int(s.Height()) - 1
	numProps := s.Props()
	// go backwards through thea beats until each prop is thrown
	for i := -1; i >= lowerGuard; i-- {
		h := s.heights[((i%l)+l)%l]
		t := i + int(h)
		if t < 0 {
			continue
		}
		st = st.setBit(t)
		thrown++
		if thrown >= numProps {
			return st
		}
	}
	return st
}

func (s *VanillaSiteswap) iterate(initialState vanillaState) (visited []vanillaState, err error) {
	visited = make([]vanillaState, 0, s.Len())
	current := initialState
	if initialState.Props() != s.Props() {
		return nil, fmt.Errorf("invalid initial state: %v", initialState)
	}
	visited = append(visited, current)
	for _, h := range s.heights {
		newSt, err := current.Transition(h)
		if err != nil {
			return nil, err
		}
		current = newSt.(vanillaState)
		visited = append(visited, newSt.(vanillaState))
	}
	if !StatesEqual(current, initialState) {
		return nil, fmt.Errorf("siteswap did not return to initial state: %v != %v", current, initialState)
	}
	return visited[:len(visited)-1], nil
}

// Vanilla creates a new vanilla siteswap with the given heights.
// The validity is not checked, so it is up to the caller to ensure that the heights are valid.
func Vanilla(heights ...Height) *VanillaSiteswap {
	s := &VanillaSiteswap{
		heights: heights,
	}
	s.init()
	return s
}

// Composition returns the composition of the siteswap with the given states.
// For composite siteswaps, it returns the cycles of states that form the composition.
// For a prime siteswap, it returns a single cycle containing {states}.
func (s *VanillaSiteswap) Composition() []Siteswap {
	// TODO currently only works for vanilla siteswaps
	// later put this into a Siteswap interface
	stack := make([]vanillaState, 0, s.Len())
	heights := make([]Height, 0, s.Len())
	visited := make(map[vanillaState]struct{}, s.Len())
	res := make([]Siteswap, 0)
	for i, st := range s.states {
		if _, ok := visited[st]; !ok {
			visited[st] = struct{}{}
		} else {
			i := FindRightMostIndex(stack, st)
			cycle := slices.Clone(stack[i:])
			res = append(res, &VanillaSiteswap{
				heights: slices.Clone(heights[i:]),
				props:   st.Props(),
				states:  cycle,
			})
			stack = stack[:i]
			heights = heights[:i]
		}
		stack = append(stack, st)
		heights = append(heights, s.heights[i])
	}
	cycle := slices.Clone(stack)
	return append(res, &VanillaSiteswap{
		heights: slices.Clone(heights),
		props:   s.Props(),
		states:  cycle,
	})
}

// normalizeRotation normalizes the siteswap by finding the rotation
// that produces the lexicographically largest sequence of heights.
// For example, 504 and 450 are equivalent, but we want to return 450
// 441 and 414 are equivalent, but we want to return 441
// It modifies the receiver's is modified in place.
func (s *VanillaSiteswap) normalizeRotation() {
	ok, idx := s.isRotationNormalized()
	if ok || idx == 0 {
		// already normalized
		return
	}
	s.heights = append(s.heights[idx:], s.heights[:idx]...)
	if s.states != nil {
		s.states = append(s.states[idx:], s.states[:idx]...)
	}
}

// isRotationNormalized checks if the siteswap is rotation normalized, i.e.,
// it is the largest lexicographically sequence of heights among all rotations.
// and returns the index of the rotation that would make it normalized.
func (s *VanillaSiteswap) isRotationNormalized() (ok bool, idx int) {
	rotator := newRotator(s.heights)
	for i := 1; i < s.Len(); i++ {
		rotated := rotator.Rotate(i)
		if slices.Compare(rotated, s.heights) > 0 {
			return false, i
		}
	}
	return true, 0
}

func compareVanilla(a, b *VanillaSiteswap) int {
	return slices.Compare(a.heights, b.heights)
}
