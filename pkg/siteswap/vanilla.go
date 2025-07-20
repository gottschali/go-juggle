package siteswap

import (
	"fmt"
	"iter"
	"slices"
	"strings"
)

// VanillaSiteswap implements the Siteswap interface
type vanillaSiteswap struct {
	// there is exactly one throw per beat
	// everything could be done by a single hand
	// we can drop any throw related information
	heights []Height
	props   int
	states  []State
}

func (s *vanillaSiteswap) String() string {
	sb := &strings.Builder{}
	for _, h := range s.heights {
		sb.WriteString(h.String())
	}
	return sb.String()
}

func (s *vanillaSiteswap) Len() int {
	return len(s.heights)
}

func (s *vanillaSiteswap) Height() Height {
	return slices.Max(s.heights)
}

func (s *vanillaSiteswap) Jugglers() int {
	return 1
}

func (s *vanillaSiteswap) Props() int {
	return s.props
}

// if normalized then Period() = Len()
func (s *vanillaSiteswap) Period() int {
	return len(s.states)
}

func (s *vanillaSiteswap) Excited() bool {
	return !slices.Contains(s.states, GroundState(uint(s.props)))
}

func (s *vanillaSiteswap) Prime() bool {
	visited := make(map[State]struct{}, s.Period())
	for _, st := range s.states {
		if _, ok := visited[st]; ok {
			// found a duplicate state, not prime
			return false
		}
		visited[st] = struct{}{}
	}
	return true
}

func (s *vanillaSiteswap) States() iter.Seq[State] {
	if s.states == nil {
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

func (s *vanillaSiteswap) Valid() error {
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
	heightsSum := int(Sum(s.heights))
	s.props = heightsSum / s.Len()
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

func (s *vanillaSiteswap) initializeState() State {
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
		st = st.set(t)
		thrown++
		if thrown >= numProps {
			return st
		}
	}
	return st
}

func (s *vanillaSiteswap) iterate(initialState State) (visited []State, err error) {
	visited = make([]State, 0, s.Len())
	current := initialState.Clone()
	if initialState.Props() != s.Props() {
		return nil, fmt.Errorf("invalid initial state: %v", initialState)
	}
	visited = append(visited, current)
	for _, h := range s.heights {
		newSt, err := current.Transition(Throw{height: h})
		if err != nil {
			return nil, err
		}
		current = newSt
		visited = append(visited, newSt)
	}
	if !current.Equal(initialState) {
		return nil, fmt.Errorf("siteswap did not return to initial state: %v != %v", current, initialState)
	}
	return visited[:len(visited)-1], nil
}

// Vanilla creates a new vanilla siteswap with the given heights.
// The validity is not checked, so it is up to the caller to ensure that the heights are valid.
func Vanilla(heights ...Height) Siteswap {
	return &vanillaSiteswap{
		heights: heights,
	}
}

// Composition returns the composition of the siteswap with the given states.
// For composite siteswaps, it returns the cycles of states that form the composition.
// For a prime siteswap, it returns a single cycle containing {states}.
func Composition(vs Siteswap, states []State) []Siteswap {
	// TODO currently only works for vanilla siteswaps
	// later put this into a Siteswap interface
	s := vs.(*vanillaSiteswap)
	stack := make([]State, 0, s.Len())
	heights := make([]Height, 0, s.Len())
	visited := make(map[State]struct{}, s.Len())
	res := make([]Siteswap, 0)
	for i, st := range states {
		if _, ok := visited[st]; !ok {
			visited[st] = struct{}{}
		} else {
			i := FindRightMostIndex(stack, st)
			cycle := slices.Clone(stack[i:])
			res = append(res, &vanillaSiteswap{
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
	return append(res, &vanillaSiteswap{
		heights: slices.Clone(heights),
		props:   s.Props(),
		states:  cycle,
	})
}
