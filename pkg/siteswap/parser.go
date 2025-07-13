package siteswap

import (
	"fmt"
)

//go:generate go tool github.com/pointlander/peg -output=grammar.peg.go grammar.peg

// parseThrow parses a single throw character from a string.
// It returns the corresponding Throw value or an error if the input is invalid.
// Throws are represented as follows:
// - '0' to '9' for throws 0 to
// - 'a' to 'o' for throws 10 to 24
func parseThrow(s string) (Height, error) {
	if len(s) != 1 {
		return -1, fmt.Errorf("invalid throw string: %s", s)
	}
	c := s[0]
	switch {
	case '0' <= c && c <= '9':
		return Height(c - '0'), nil
	case 'a' <= c && c <= 'o':
		return Height(c - 'a' + 10), nil
	default:
		return -1, fmt.Errorf("invalid throw character: %s", s)
	}
}

// parse parses a siteswap string and returns a Simple instance.
func parse(s string) (Siteswap, error) {
	p := parser{
		Buffer: s,
		s:      Siteswap{},
		i:      -1,
	}
	err := p.Init()
	if err != nil {
		return Siteswap{}, fmt.Errorf("failed to initialize parser: %w", err)
	}
	if err := p.Parse(1); err != nil {
		return Siteswap{}, fmt.Errorf("failed to parse siteswap: %w", err)
	}
	p.Execute()
	p.s.beats = p.s.beats[:len(p.s.beats)-1] // Remove the last empty beat
	return p.s, nil
}
