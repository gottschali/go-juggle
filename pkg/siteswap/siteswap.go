// Package siteswap provides functionality related to juggling siteswaps.
// It includes methods for parsing, validating, and manipulating siteswap strings.
package siteswap

import (
	"fmt"
	"strings"

	"log"
)

// maybe we later use an interface for different types of siteswaps

// MaxThrowHeight is the maximum height of a throw in a siteswap pattern.
// Throws can be represented by digits 0-9, lowercase letters a-o (10-24)
const MaxThrowHeight = 24

// Height represents a single Height in a siteswap pattern.
// invariant: 0 <= t <= MaxThrowHeight
type Height int

func (t Height) String() string {
	switch {
	case 0 <= t && t < 10:
		return fmt.Sprintf("%d", t)
	case 10 <= t && t <= MaxThrowHeight:
		return fmt.Sprintf("%c", 'a'+(t-10))
	default:
		log.Printf("invalid throw: %d", t)
		return "#"
	}
}

// Throw represents a single throw in a siteswap pattern.
type Throw struct {
	height Height
	// maybe can just use handTarget instead of passed and crossed
	crossed bool
	passed  bool
	hand    int
	juggler int
}

func (t Throw) String() string {
	var sb strings.Builder
	sb.WriteString(t.height.String())
	if t.crossed {
		sb.WriteString("x")
	}
	if t.passed {
		sb.WriteString("p")
	}
	return sb.String()
}

// Throws represents a collection of throws at a beat in a siteswap pattern.
type throws []Throw

type handThrows []throws

// Siteswap represents a simple siteswap pattern.
type Siteswap struct {
	// Add fields as necessary to represent a siteswap
	beats []handThrows
	// true iff the siteswap is synchronous
	synchronous bool
	// true iff the siteswap contains multiplex throws
	multiplex bool
	asterisk  bool
	passing   bool
	// number of jugglers in the siteswap
	jugglers int
	// number of props in the siteswap
	props int
	// highest throw in the siteswap
	highestThrow Height
	states       []state
}

// Len returns the number of beats in the siteswap.
func (s *Siteswap) Len() int {
	return len(s.beats)
}

// Jugglers returns the number of jugglers in the siteswap.
func (s *Siteswap) Jugglers() int {
	return s.jugglers
}

// Props returns the number of props in the siteswap.
func (s *Siteswap) Props() int {
	return s.props
}

// Height returns the highest throw in the siteswap.
func (s *Siteswap) Height() Height {
	return s.highestThrow
}

// Period returns the period of the siteswap.
func (s *Siteswap) Period() int {
	return len(s.states)
}

// Add throws of a hand to the current beat in the siteswap.
// Helper for the parser
func (s *Siteswap) addThrows(i int, ts []Throw) {
	if i >= len(s.beats) {
		s.beats = append(s.beats, []throws{})
	}
	s.beats[i] = append(s.beats[i], ts)
}

func (s *Siteswap) byJuggler() [][]handThrows {
	result := make([][]handThrows, s.Jugglers())
	// initialize result for every juggler to the same slice structure as s.beats
	for j := range result {
		result[j] = make([]handThrows, len(s.beats))
		for i := range result[j] {
			result[j][i] = make([]throws, len(s.beats[i]))
		}
	}
	// distribute throws to jugglers
	for i, beat := range s.beats {
		for _, handThrows := range beat {
			for _, throw := range handThrows {
				if throw.juggler >= len(result) {
					log.Printf("throw juggler index %d exceeds number of jugglers %d", throw.juggler, len(result))
					continue
				}
				result[throw.juggler][i][throw.hand] = append(result[throw.juggler][i][throw.hand], throw)
			}
		}
	}

	return result
}

func (s Siteswap) String() string {
	var sb strings.Builder
	if s.passing {
		sb.WriteString("<")
	}
	byJugglers := s.byJuggler()
	for juggler, beats := range byJugglers {
		for _, beat := range beats {
			if s.synchronous {
				sb.WriteString("(")
			}
			for hand, handThrows := range beat {
				if len(handThrows) == 0 {
					continue
				}
				if hand > 0 {
					sb.WriteString(",")
				}
				if s.multiplex && len(handThrows) > 1 {
					sb.WriteString("[")
				}
				for _, throw := range handThrows {
					sb.WriteString(throw.String())
				}
				if s.multiplex && len(handThrows) > 1 {
					sb.WriteString("]")
				}
			}
			if s.synchronous {
				sb.WriteString(")")
			}
		}
		if s.passing && juggler < len(byJugglers)-1 {
			sb.WriteString("|")
		}
	}
	if s.passing {
		sb.WriteString(">")
	}
	if s.asterisk {
		sb.WriteString("*")
	}
	return sb.String()
}

// New creates a new Simple siteswap instance from a string representation.
func New(s string) (Siteswap, error) {
	var ss Siteswap
	if err := ss.UnmarshalText([]byte(s)); err != nil {
		return Siteswap{}, err
	}
	if err := ss.validate(); err != nil {
		return Siteswap{}, fmt.Errorf("invalid siteswap: %w", err)
	}
	return ss, nil
}

func (s *Siteswap) validate() error {
	// - check if 'p' is only used for passes
	// - TODO check if 'x' modifier is used correctly
	// - check number of balls
	// - TODO check if the pattern is valid
	// - TODO Passing handling
	// 	 - average tests can fail for passing siteswaps without passes, e.g., <(4,4)|3>
	//   - so also number of props is wrong
	// What is the interpretation of px / xp together?
	if len(s.beats) == 0 {
		return fmt.Errorf("siteswap cannot be empty")
	}
	heightAccum := 0
	jugglerHands := make(map[int]int)
	for _, beat := range s.beats {
		for _, handThrows := range beat {
			for _, throw := range handThrows {
				if throw.height < 0 || throw.height > MaxThrowHeight {
					return fmt.Errorf("exceeds maximum throw height: %d", throw.height)
				}
				if throw.height > s.highestThrow {
					s.highestThrow = throw.height
				}
				heightAccum += int(throw.height)
				if throw.passed && !s.passing {
					return fmt.Errorf("throw is passed but siteswap is not passing: %s", throw)
				}
				if throw.juggler >= s.jugglers {
					s.jugglers = throw.juggler + 1
				}
				if jugglerHands[throw.juggler] < throw.hand+1 {
					jugglerHands[throw.juggler] = throw.hand + 1
				}
			}
		}
	}
	if s.passing && s.jugglers < 2 {
		return fmt.Errorf("passing siteswap requires at least 2 jugglers, got %d", s.jugglers)
	}
	if !s.passing && s.jugglers > 1 {
		return fmt.Errorf("non-passing siteswap cannot have more than 1 juggler, got %d", s.jugglers)
	}
	totalHands := 0
	for juggler, hands := range jugglerHands {
		if hands < 1 {
			return fmt.Errorf("juggler %d has no hands", juggler)
		}
		totalHands += hands
	}
	if heightAccum%(totalHands*s.Len()) != 0 {
		avg := float64(heightAccum) / float64(totalHands*s.Len())
		return fmt.Errorf("invalid siteswap: average test failed %f", avg)
	}
	s.props = heightAccum / (totalHands * s.Len())

	if !s.synchronous && !s.multiplex && !s.passing {
		states, err := s.getStates()
		if err != nil {
			return fmt.Errorf("invalid siteswap: %w", err)
		}
		s.states = states
	}
	return nil
}

func (s *Siteswap) getStates() ([]state, error) {
	if s.synchronous || s.multiplex || s.passing {
		return nil, fmt.Errorf("states not implemented for synchronous, multiplex or passing siteswaps")
	}
	initial := initializeState(s)
	visited, err := initial.iterate(s)
	if err != nil {
		return nil, fmt.Errorf("failed to iterate states: %w", err)
	}
	for i, st := range visited {
		visited[i] = st.TrimRight()
	}
	return visited, nil
}

// UnmarshalText parses a siteswap string and populates the Simple instance.
// Implements encoding.TextUnmarshaler interface.
func (s *Siteswap) UnmarshalText(text []byte) error {
	parsed, err := parse(string(text))
	if err != nil {
		return err
	}
	*s = parsed
	return nil
}
