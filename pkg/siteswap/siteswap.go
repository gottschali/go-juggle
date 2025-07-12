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

// Throw represents a single Throw in a siteswap pattern.
// invariant: 0 <= t <= MaxThrowHeight
type Throw int

func (t Throw) String() string {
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

// Simple represents a simple siteswap pattern.
type Simple struct {
	// Add fields as necessary to represent a siteswap
	beats []Throw
	// true iff the siteswap is synchronous
	synchronous bool
	// true iff the siteswap contains multiplex throws
	multiplex bool
}

func (s Simple) String() string {
	var sb strings.Builder
	for _, b := range s.beats {
		sb.WriteString(b.String())
	}
	return sb.String()
}

// New creates a new Simple siteswap instance from a string representation.
func New(s string) (Simple, error) {
	var ss Simple
	if err := ss.UnmarshalText([]byte(s)); err != nil {
		return Simple{}, err
	}
	return ss, nil
}

// UnmarshalText parses a siteswap string and populates the Simple instance.
// Implements encoding.TextUnmarshaler interface.
func (s *Simple) UnmarshalText(text []byte) error {
	parsed, err := parse(string(text))
	if err != nil {
		return err
	}
	*s = parsed
	return nil
}
