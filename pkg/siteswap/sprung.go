package siteswap

import (
	"fmt"
	"strings"
)

// DefaultSprungFiller is the throw a sprung pattern's extra prop is made
// with unless asked otherwise: 2x, bounced back and forth along the bottom.
const DefaultSprungFiller Height = 2

// Sprung is the sprung version of an async pattern: a sync pattern that is
// the async one a beat longer per throw, done with a short dwell time while
// a prop is thrown across the bottom (see the Juggling Wiki's Sprung
// patterns).
//
// Each throw is doubled and goes to alternate hands, with an x when the
// original was odd; the other hand throws the filler. An async pattern of
// odd period takes a star, since its hands swap every round: 423 is
// (8,2x)(2x,4)(6x,2x)*.
//
// filler is the height of that other throw, 2 (2x) unless asked otherwise.
// It must be even and at least 2, and crosses when half of it is odd (2x, 4,
// 6x, 8, ...): those are the throws that land in the next pair's free hand.
// Every pair then carries filler/2 more props: the pattern has that many
// more than the one it was made from.
//
// Only a vanilla async pattern is sprung.
func Sprung(notation string, filler Height) (*Siteswap, error) {
	fill, err := sprungFiller(filler)
	if err != nil {
		return nil, err
	}
	v, _, err := read(notation)
	if err != nil {
		return nil, err
	}
	if v == nil {
		return nil, fmt.Errorf("only a vanilla async pattern is sprung, not %s", notation)
	}
	var sb strings.Builder
	for i, h := range v.heights {
		throw := Height(2 * h).String()
		if h%2 == 1 {
			throw += "x"
		}
		if i%2 == 0 {
			fmt.Fprintf(&sb, "(%s,%s)", throw, fill)
		} else {
			fmt.Fprintf(&sb, "(%s,%s)", fill, throw)
		}
	}
	if len(v.heights)%2 == 1 {
		sb.WriteByte('*')
	}
	return New(sb.String())
}

// Desprung is the async pattern a sprung one was made from, the inverse of
// Sprung: it reads a sync pattern whose every pair has a throw of the
// filler and one other, the others alternating between the hands, and
// halves the others. The filler may start on either hand (the pattern is
// then begun a throw later), and a star may be written out.
//
// An error says what keeps the pattern from being sprung with that filler.
func Desprung(notation string, filler Height) (*Siteswap, error) {
	if _, err := sprungFiller(filler); err != nil {
		return nil, err
	}
	v, p, err := read(notation)
	if err != nil {
		return nil, err
	}
	switch {
	case v != nil:
		return nil, fmt.Errorf("%s is async: only a sync pattern is desprung", notation)
	case p.poly() || p.jugglers() != 1 || p.handsPer != 2:
		return nil, fmt.Errorf("only a solo sync pattern is desprung")
	case p.multiplex() > 1:
		return nil, fmt.Errorf("multiplex patterns are not desprung")
	}
	var firstErr error
	for start := range 2 {
		heights, err := desprungHeights(p, filler, start)
		if err == nil {
			return New(Vanilla(shortestRepeat(heights)...).String())
		}
		if firstErr == nil {
			firstErr = err // the one for the filler on the left
		}
	}
	return nil, firstErr
}

// desprungHeights halves the throw of each pair that is not the filler,
// when the throws of the pairs alternate hands from start, or says which
// pair breaks it.
func desprungHeights(p *pattern, filler Height, start int) ([]Height, error) {
	var heights []Height
	for pair := range p.period / 2 {
		beat := 2 * pair
		real := (pair + start) % 2
		if err := checkFiller(p, beat, 1-real, filler); err != nil {
			return nil, fmt.Errorf("pair %d: %w", pair+1, err)
		}
		t, ok := onlyThrow(p.throws[beat][real])
		if !ok {
			return nil, fmt.Errorf("pair %d: more than one throw from a hand", pair+1)
		}
		if t.height%2 != 0 || crosses(t, real) != (t.height/2%2 == 1) {
			return nil, fmt.Errorf("pair %d: %s is not a throw doubled", pair+1, throwText(t, real))
		}
		heights = append(heights, t.height/2)
	}
	return heights, nil
}

// checkFiller checks that hand throws the filler at beat.
func checkFiller(p *pattern, beat, hand int, filler Height) error {
	t, ok := onlyThrow(p.throws[beat][hand])
	if !ok || t.height != filler || crosses(t, hand) != (filler/2%2 == 1) {
		return fmt.Errorf("the other hand does not throw %s", fillerNotation(filler))
	}
	return nil
}

// onlyThrow is a hand's throw at a beat: no throw is a 0, several are no
// answer.
func onlyThrow(ts []patternThrow) (patternThrow, bool) {
	switch len(ts) {
	case 0:
		return patternThrow{}, true
	case 1:
		return ts[0], true
	}
	return patternThrow{}, false
}

func crosses(t patternThrow, hand int) bool {
	return t.height > 0 && t.to != hand
}

func throwText(t patternThrow, hand int) string {
	if crosses(t, hand) {
		return t.height.String() + "x"
	}
	return t.height.String()
}

// sprungFiller writes a filler throw: its height, with an x when it
// crosses, or says why it is none.
func sprungFiller(filler Height) (string, error) {
	if filler < 2 || filler%2 != 0 {
		return "", fmt.Errorf("the filler must be an even throw of at least 2, not %s", filler)
	}
	return fillerNotation(filler), nil
}

func fillerNotation(filler Height) string {
	if filler/2%2 == 1 {
		return filler.String() + "x"
	}
	return filler.String()
}

// shortestRepeat is the shortest block heights is that block repeated.
func shortestRepeat(heights []Height) []Height {
	n := len(heights)
	for d := 1; d < n; d++ {
		if n%d != 0 {
			continue
		}
		same := true
		for i := d; i < n; i++ {
			if heights[i] != heights[i-d] {
				same = false
				break
			}
		}
		if same {
			return heights[:d]
		}
	}
	return heights
}
