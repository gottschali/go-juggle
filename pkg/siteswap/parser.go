package siteswap

import (
	"fmt"
)

//go:generate go tool github.com/pointlander/peg -output=grammar.peg.go grammar.peg

// parseThrow parses a single throw character from a string.
// It returns the corresponding Throw value or an error if the input is invalid.
// Throws are represented as follows:
// - '0' to '9' for throws 0 to
// - 'a' to 'z' for throws 10 to 35
// - 'A' to 'Z' for throws 36 to 61
func parseThrow(s string) (Throw, error) {
	if len(s) != 1 {
		return -1, fmt.Errorf("invalid throw string: %s", s)
	}
	c := s[0]
	switch {
	case '0' <= c && c <= '9':
		return Throw(c - '0'), nil
	case 'a' <= c && c <= 'z':
		return Throw(c - 'a' + 10), nil
	case 'A' <= c && c <= 'Z':
		return Throw(c - 'A' + 36), nil
	default:
		return -1, fmt.Errorf("invalid throw character: %s", s)
	}
}

// parse parses a siteswap string and returns a Simple instance.
func parse(s string) (Simple, error) {
	p := parser{
		Buffer: s,
		simple: Simple{
			beats: []Throw{},
		},
	}
	err := p.Init()
	if err != nil {
		return Simple{}, fmt.Errorf("failed to initialize parser: %w", err)
	}
	if err := p.Parse(1); err != nil {
		return Simple{}, fmt.Errorf("failed to parse siteswap: %w", err)
	}
	p.Execute()
	p.PrintSyntaxTree()
	return p.simple, nil
}
