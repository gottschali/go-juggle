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
type Throws []Throw

// Siteswap represents a simple siteswap pattern.
type Siteswap struct {
	// Add fields as necessary to represent a siteswap
	beats []Throws
	// true iff the siteswap is synchronous
	synchronous bool
	// true iff the siteswap contains multiplex throws
	multiplex bool
	asterisk  bool
}

func (s Siteswap) String() string {
	var sb strings.Builder
	for _, b := range s.beats {
		if s.synchronous {
			sb.WriteString("(")
		}

		if s.multiplex && len(b) > 1 {
			sb.WriteString("[")
		}
		prevHand := -1
		for _, t := range b {
			if t.hand != prevHand && prevHand != -1 {
				sb.WriteString(",")
			}
			sb.WriteString(t.String())
			prevHand = t.hand
		}
		if s.multiplex && len(b) > 1 {
			sb.WriteString("]")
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
