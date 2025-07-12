// Package siteswap provides functionality related to juggling siteswaps.
// It includes methods for parsing, validating, and manipulating siteswap strings.
package siteswap

import "fmt"

// maybe we later use an interface for different types of siteswaps

type Simple struct {
	// Add fields as necessary to represent a siteswap
}

// New creates a new Simple siteswap instance from a string representation.
func New(s string) (Simple, error) {
	var ss Simple
	ss.UnmarshalText([]byte(s))
	return ss, nil
}

func (ss *Simple) UnmarshalText(text []byte) error {
	// parsing logic here
	return fmt.Errorf("not implemented yet")
}
