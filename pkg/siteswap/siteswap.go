// Package siteswap provides functionality related to juggling siteswaps.
// It includes methods for parsing, validating, and manipulating siteswap strings.
package siteswap

import (
	"fmt"
)

// V, M, (common)
// Wrapper (V, M)
// General: struct, that is almost InfoResult
// Conversions V->G, M->G
// sorting: just on G
// parsing: returns Wrapper (we don't know which one it is yet)
// If we know what: ParseV, ParseM should be used and make it simpler
// tests -> split into different V, M, ...

// Siteswap is the general siteswap representation.
// It should be suitable for all kind of siteswaps (simple, async, multiplex, multi-handed, passing).
type Siteswap struct {
	Notation    string
	Valid       bool
	Error       string
	Props       int
	Jugglers    int
	Period      int
	MaxHeight   Height
	IsPrime     bool
	IsExcited   bool
	States      []State
	Normalized  string
	Entry       []Throw
	Exit        []Throw
	Composition []string
	Orbits      []string
	FullOrbits  []*VanillaSiteswap
}

func (s *Siteswap) String() string {
	return s.Notation
}

// dumper converts the MultiHandedSiteswap to the common Siteswap structure
type dumper interface {
	Dump() *Siteswap
}

type validator interface {
	// Validate returns nil if the siteswap is valid.
	// Otherwise it returns an error containing the reason why.
	Validate() error
}

type common interface {
	validator
	fmt.Stringer
	dumper
}

type parseWrapper struct {
	common
	v *VanillaSiteswap
	m *MultiHandedSiteswap
}

// New creates a new Siteswap instance from a string representation.
func New(notation string) (*Siteswap, error) {
	w, err := parse(notation)
	if err != nil {
		return nil, err
	}
	if err := w.Validate(); err != nil {
		return nil, fmt.Errorf("invalid siteswap: %w", err)
	}
	return w.Dump(), nil
}
