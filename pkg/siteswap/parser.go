package siteswap

import (
	"fmt"
	"slices"
	"strconv"
	"strings"

	"github.com/gottschali/go-juggle/pkg/prelude"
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

// MaxNotationHeight is the highest throw a notation may ask for: higher
// than letters reach (ADR 0007), but bounded, as a pattern's states take
// memory in proportion to its highest throw.
const MaxNotationHeight = 999

// parseLongHeight parses a height of any number of digits, or a letter.
func parseLongHeight(s string) (Height, error) {
	if len(s) == 1 {
		return ParseHeight(s)
	}
	n, err := strconv.Atoi(s)
	if err != nil || n > MaxNotationHeight {
		return invalidHeight, fmt.Errorf("invalid throw height: %s (at most %d)", s, MaxNotationHeight)
	}
	return Height(n), nil
}

// addHeight records a throw of the written height on the current beat and
// hand.
func (p *parser) addHeight(text string) {
	t, err := parseLongHeight(text)
	if err != nil {
		p.errs = append(p.errs, err)
		return
	}
	p.throws = append(p.throws, generalThrow{
		height: t,
		source: manipulator{
			juggler: p.juggler,
			hand:    p.currentHand,
		},
		beat: p.beat,
	})
}

// namePassCatcher records the juggler the last throw is passed to, named
// by letter: 3pC. Only a pass names one.
func (p *parser) namePassCatcher(letter string) {
	t := &p.throws[len(p.throws)-1]
	if !t.passed {
		p.errs = append(p.errs, fmt.Errorf("%s%s: only a pass names its catcher, as in %sp%s", t, letter, t, letter))
		return
	}
	t.named = true
	t.target.juggler = int(letter[0] - 'A')
}

// maxVanillaHeight is the highest throw VanillaSiteswap handles: its
// states are a bit per beat ahead in a uint64.
const maxVanillaHeight = 63

// addPolyValue records a polyrhythm's throw as written, on the current
// cycle and hand (see pattern.go's polyPattern).
func (p *parser) addPolyValue(text string) {
	p.throws = append(p.throws, generalThrow{
		source: manipulator{
			juggler: p.juggler,
			hand:    p.currentHand,
		},
		beat:    p.beat,
		index:   p.index,
		written: text,
	})
	p.index++
}

var vanillaFlags = Flags{}

// NewVanilla parses vanilla siteswap notation
func NewVanilla(notation string) (*VanillaSiteswap, error) {
	p, err := parse(notation)
	if err != nil {
		return nil, err
	}
	v, ok := p.vanilla()
	if !ok {
		return nil, fmt.Errorf("not a vanilla siteswap")
	}
	if err := v.Validate(); err != nil {
		return nil, fmt.Errorf("invalid siteswap: %w", err)
	}
	return v, nil
}

// ParseHeights reads vanilla notation's throws without checking that they
// make a siteswap, as for Rearrange.
func ParseHeights(notation string) ([]Height, error) {
	p, err := parse(notation)
	if err != nil {
		return nil, err
	}
	v, ok := p.vanilla()
	if !ok {
		return nil, fmt.Errorf("%s is not a sequence of plain throws, one a beat", notation)
	}
	return v.heights, nil
}

// parse reads a notation's syntax: its throws, by juggler, hand and beat.
// Whether they make a siteswap is for vanilla and pattern to tell.
func parse(notation string) (*parser, error) {
	p := &parser{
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
	// x marks a sync throw that crosses; an async throw crosses or not by
	// its height, so an x there is a mistake rather than something to ignore.
	if !p.flags.Sync && !p.flags.Polyrhythm {
		for _, t := range p.throws {
			if t.crossed {
				return nil, fmt.Errorf("%sx: x is for sync throws only; an async throw crosses when its height is odd", t.height)
			}
		}
	}
	// ugly hack: remove last hand
	p.hands = p.hands[:len(p.hands)-1]
	return p, nil
}

// vanilla is the parsed siteswap as a VanillaSiteswap, when the notation is
// plain vanilla: one juggler, one throw a beat.
//
// A throw too high for VanillaState's bits leaves it to pattern, whose
// states have no such limit, and so does a tossed throw (T), which a
// VanillaSiteswap's heights cannot record.
func (p *parser) vanilla() (*VanillaSiteswap, bool) {
	if p.flags != vanillaFlags {
		return nil, false
	}
	if slices.ContainsFunc(p.throws, func(t generalThrow) bool { return t.height > maxVanillaHeight || t.tossed }) {
		return nil, false
	}
	return Vanilla(prelude.Map(p.throws, generalThrow.Height)...), true
}

// pattern places the parsed throws in time. A throw goes to the hand on
// its own side unless it crosses (x), and to the same juggler unless it is
// passed (p), to the next one or the one it names (pC). An asterisk adds the mirrored half. It
// fails where the notation asks for what no pattern does: a pass without a
// second juggler, a throw too high, an async juggler among sync ones, an
// asterisk on an async pattern. Whether the throws fit together is
// pattern.validate's to tell.
func (p *parser) pattern() (*pattern, error) {
	jugglers := p.juggler
	if p.numBeats == 0 {
		return nil, fmt.Errorf("siteswap cannot be empty")
	}
	if p.flags.Polyrhythm {
		return p.polyPattern()
	}
	if p.flags.Passing && jugglers < 2 {
		return nil, fmt.Errorf("passing siteswap requires at least 2 jugglers, got %d", jugglers)
	}
	if !p.flags.Passing && jugglers > 1 {
		return nil, fmt.Errorf("non-passing siteswap cannot have more than 1 juggler, got %d", jugglers)
	}
	scale := 1
	if p.flags.Sync {
		scale = 2
		for j, n := range p.hands {
			if n != 2 {
				return nil, fmt.Errorf("juggler %d juggles async among sync jugglers", j+1)
			}
		}
	}
	halves := 1
	if p.flags.asterisk {
		if !p.flags.Sync {
			return nil, fmt.Errorf("an asterisk repeats a sync pattern with the hands swapped")
		}
		halves = 2
	}
	throws, beats := p.throws, p.numBeats
	if len(p.lens) > 1 {
		// Jugglers with a shorter period repeat it until all line up.
		beats = 1
		for _, n := range p.lens {
			beats = lcm(beats, n)
		}
		throws = nil
		for _, t := range p.throws {
			n := p.lens[t.source.juggler]
			for k := 0; k < beats/n; k++ {
				r := t
				r.beat += k * n
				throws = append(throws, r)
			}
		}
	}
	first := prefixSum(p.hands)
	pat := newPattern(beats*scale*halves, first[jugglers])
	pat.notation = strings.Join(strings.Fields(p.Buffer), "")
	pat.step = scale
	pat.handsPer = scale // checked above: sync jugglers have 2 hands, async 1
	for _, t := range throws {
		if t.passed && !p.flags.Passing {
			return nil, fmt.Errorf("throw is passed but siteswap is not passing: %s", t)
		}
		from := first[t.source.juggler] + t.source.hand
		juggler := t.source.juggler
		if t.passed {
			juggler = t.target.juggler % jugglers
		}
		if t.named {
			switch {
			case t.target.juggler >= jugglers:
				return nil, fmt.Errorf("%s: there is no juggler %s among %d", t, jugglerLetter(t.target.juggler), jugglers)
			case juggler == t.source.juggler:
				return nil, fmt.Errorf("%s: juggler %s passes to themself", t, jugglerLetter(juggler))
			}
		}
		side := min(t.source.hand, p.hands[juggler]-1)
		if t.crossed {
			side = p.hands[juggler] - 1 - side
		}
		to := first[juggler] + side
		pat.add(t.beat*scale, from, patternThrow{height: t.height, to: to, tossed: t.tossed})
		if halves == 2 {
			// the mirrored half: each juggler's two hands swapped
			pat.add((beats+t.beat)*scale, from^1, patternThrow{height: t.height, to: to ^ 1, tossed: t.tossed})
		}
	}
	return pat, nil
}

// prefixSum returns the running totals of xs, from 0: ps[i] is the sum of
// the first i elements, so juggler j's first hand is prefixSum(hands)[j].
func prefixSum(xs []int) (ps []int) {
	ps = make([]int, len(xs)+1)
	for i, x := range xs {
		ps[i+1] = ps[i] + x
	}
	return
}

// Flags determine the flavour of the siteswap.
type Flags struct {
	Multiplex  bool
	Sync       bool
	Passing    bool
	Polyrhythm bool
	// Prechac is a pattern written in Prechac notation, 4.5p 3 3 (ADR 0012).
	Prechac  bool
	asterisk bool
}
