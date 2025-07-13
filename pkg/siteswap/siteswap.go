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
}

// Advance the current beat in the siteswap.
// Helper for the parser
func (s *Siteswap) advanceBeat() {
	s.beats = append(s.beats, []throws{})
}

// Add throws of a hand to the current beat in the siteswap.
// Helper for the parser
func (s *Siteswap) addThrows(throws []Throw) {
	if len(s.beats) == 0 {
		s.advanceBeat()
	}
	s.beats[len(s.beats)-1] = append(s.beats[len(s.beats)-1], throws)
}

func (s Siteswap) String() string {
	var sb strings.Builder
	// sb.WriteString(fmt.Sprintf("(%v)", s.beats))
	for _, beat := range s.beats {
		if s.synchronous {
			sb.WriteString("(")
		}
		for hand, handThrows := range beat {
			if s.multiplex && len(handThrows) > 1 {
				sb.WriteString("[")
			}
			for _, throw := range handThrows {
				sb.WriteString(throw.String())
			}
			if s.multiplex && len(handThrows) > 1 {
				sb.WriteString("]")
			}
			if hand < len(beat)-1 {
				sb.WriteString(",")
			}
		}
		if s.synchronous {
			sb.WriteString(")")
		}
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
	return ss, nil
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
