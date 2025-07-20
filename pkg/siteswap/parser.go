package siteswap

import (
	"fmt"
)

//go:generate go tool github.com/pointlander/peg -output=grammar.peg.go grammar.peg

const invalidHeight Height = 'p'

// parseThrow parses a single throw character from a string.
// It returns the corresponding Throw value or an error if the input is invalid.
// Throws are represented as follows:
// - '0' to '9' for throws 0 to
// - 'a' to 'o' for throws 10 to 24
func parseThrow(s string) (Height, error) {
	if len(s) != 1 {
		return invalidHeight, fmt.Errorf("invalid throw string: %s", s)
	}
	c := s[0]
	switch {
	case '0' <= c && c <= '9':
		return Height(c - '0'), nil
	case 'a' <= c && c <= 'o':
		return Height(c - 'a' + 10), nil
	default:
		return invalidHeight, fmt.Errorf("invalid throw character: %s", s)
	}
}

var vanillaFlags = siteswapFlags{}

// parse parses a siteswap string and returns a Simple instance.
func parse(notation string) (Siteswap, error) {
	p := parser{
		Buffer: notation,
		hands:  []int{1},
	}
	err := p.Init()
	if err != nil {
		return nil, fmt.Errorf("failed to initialize parser: %w", err)
	}
	if err := p.Parse(1); err != nil {
		return nil, fmt.Errorf("failed to parse siteswap: %w", err)
	}
	p.Execute()
	if len(p.errs) > 0 {
		return nil, fmt.Errorf("parsing failed with errors %v", p.errs)
	}
	// ugly hack: remove last hand
	p.hands = p.hands[:len(p.hands)-1]
	// <- siteSwapFlags
	// if flags.XY ...
	// <- throwBuffer
	// Reproduce the old behavior:
	var s Siteswap
	if p.flags == vanillaFlags {
		t := &vanillaSiteswap{}
		if err := t.fromParser(p); err != nil {
			return nil, fmt.Errorf("failed to initialize siteswap: %w", err)
		}
		s = t
	} else {
		t := &oldSiteswap{}
		if err := t.fromParser(p); err != nil {
			return nil, fmt.Errorf("failed to initialize siteswap: %w", err)
		}
		s = t
	}
	// TODO: throws need post processing for handling targets
	// and number of jugglers
	return s, nil
}

// flags can be set during parsing.
// at the end, select the concrete type to be used
type siteswapFlags struct {
	multiplex bool
	sync      bool
	passing   bool
	asterisk  bool
}

// MultiHanded return true if multiple hands are used in the siteswap.
func (s *siteswapFlags) MultiHanded() bool {
	return s.sync || s.passing
}
