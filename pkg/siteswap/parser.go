package siteswap

import (
	"fmt"
)

//go:generate go tool github.com/pointlander/peg -output=grammar.peg.go grammar.peg

const invalidHeight Height = 'p'

// ParseHeight parses a single throw character from a string.
// It returns the corresponding Throw value or an error if the input is invalid.
// Throws are represented as follows:
// - '0' to '9' for throws 0 to
// - 'a' to 'o' for throws 10 to 24
func ParseHeight(s string) (Height, error) {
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

var vanillaFlags = Flags{}

// NewVanilla parses vanilla siteswap notation
func NewVanilla(notation string) (*VanillaSiteswap, error) {
	w, err := parse(notation)
	if w.v == nil {
		return nil, fmt.Errorf("not a vanilla siteswap")
	}
	if err := w.Validate(); err != nil {
		return nil, fmt.Errorf("invalid siteswap: %w", err)
	}
	return w.v, err
}

// parse parses a siteswap string and returns
func parse(notation string) (parseWrapper, error) {
	p := parser{
		Buffer: notation,
		hands:  []int{1},
	}
	err := p.Init()
	if err != nil {
		return parseWrapper{}, fmt.Errorf("failed to initialize parser: %w", err)
	}
	if err := p.Parse(1); err != nil {
		return parseWrapper{}, fmt.Errorf("failed to parse siteswap: %w", err)
	}
	p.Execute()
	if len(p.errs) > 0 {
		return parseWrapper{}, fmt.Errorf("parsing failed with errors %v", p.errs)
	}
	// ugly hack: remove last hand
	p.hands = p.hands[:len(p.hands)-1]
	// <- siteSwapFlags
	// if flags.XY ...
	// <- throwBuffer
	// Reproduce the old behavior:
	if p.flags == vanillaFlags {
		v := Vanilla(Map(p.throws, func(t generalThrow) Height {
			return t.Height()
		})...)
		return parseWrapper{common: v, v: v}, nil
	}
	t := &MultiHandedSiteswap{}
	if err := t.fromParser(p); err != nil {
		return parseWrapper{}, fmt.Errorf("failed to initialize siteswap: %w", err)
	}
	// TODO: throws need post processing for handling targets
	// and number of jugglers
	return parseWrapper{common: t, m: t}, nil
}

// flags can be set during parsing.
// at the end, select the concrete type to be used
type Flags struct {
	multiplex bool
	sync      bool
	passing   bool
	asterisk  bool
}

// MultiHanded return true if multiple hands are used in the siteswap.
func (s *Flags) MultiHanded() bool {
	return s.sync || s.passing
}
