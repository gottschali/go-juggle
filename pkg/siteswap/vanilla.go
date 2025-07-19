package siteswap

import (
	"fmt"
	"iter"
	"slices"
	"strings"

	"golang.org/x/exp/constraints"
)

// VanillaSiteswap implements the Siteswap interface
type vanillaSiteswap struct {
	// there is exactly one throw per beat
	// everything could be done by a single hand
	// we can drop any throw related information
	heights []Height
	props   int
	states  []state
}

// Sum returns the sum of all elements in the slice xs.
// if it is empty, it returns the zero value of T.
func Sum[T constraints.Integer | constraints.Float](xs []T) (sum T) {
	for _, x := range xs {
		sum += x
	}
	return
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
	return s.Len()
}

func (s *vanillaSiteswap) States() iter.Seq[State] {
	return func(yield func(State) bool) {
		for _, st := range s.states {
			if !yield(st) {
				return
			}
		}
	}
}

func (s *vanillaSiteswap) Valid() error {
	covered := make([]int, s.Period())
	for i, h := range s.heights {
		covered[(i+int(h))%s.Period()]++
	}
	for i, c := range covered {
		if c > 1 {
			return fmt.Errorf("invalid siteswap: multiple throws in one beat at position %d with height %d", i, c)
		}
		if c == 0 {
			return fmt.Errorf("invalid siteswap: no throw in one beat at position %d", i)
		}
	}
	return nil
}

func (s *vanillaSiteswap) fromParser(p parser) error {
	s.heights = make([]Height, len(p.throws))
	for _, t := range p.throws {
		s.heights[t.beat] = t.height
	}
	heightsSum := int(Sum(s.heights))
	s.props = heightsSum / s.Len()
	return nil
}
