package siteswap

import (
	"fmt"
	"strings"
)

// nameMatcher checks whether a siteswap belongs to a named pattern family
// and, if so, returns its name.
type nameMatcher func(*VanillaSiteswap) (string, bool)

var nameMatchers = []nameMatcher{
	nameCascadeOrFountain,
	nameShowerFamily,
	nameSnake,
	nameUpFlash,
	nameWithAHole,
	nameHighLowFountain,
	nameHighLow,
}

// Name returns the name of the siteswap.
func (s *VanillaSiteswap) Name() string {
	for _, match := range nameMatchers {
		if name, ok := match(s); ok {
			return name
		}
	}
	return ""
}

// nameCascadeOrFountain matches period-1 siteswaps: the cascade (odd
// height) or fountain (even height).
func nameCascadeOrFountain(s *VanillaSiteswap) (string, bool) {
	if s.Period() != 1 {
		return "", false
	}
	base := fmt.Sprintf("%d ball", s.props)
	if s.heights[0]%2 == 0 {
		return base + " fountain", true
	}
	return base + " cascade", true
}

// nameShowerFamily matches period-2 siteswaps: balls in one hand (0),
// shower (1), or half shower (3 or 5).
func nameShowerFamily(s *VanillaSiteswap) (string, bool) {
	if s.Period() != 2 {
		return "", false
	}
	base := fmt.Sprintf("%d ball", s.props)
	switch s.heights[1] {
	case 0:
		return base + "s in one hand", true
	case 1:
		return base + " shower", true
	case 3, 5:
		return base + " half shower", true
	default:
		return "", false
	}
}

// nameSnake matches odd-period siteswaps that alternate a single nonzero
// height with zero, e.g. 50505: nonzero at every even index, zero at every
// odd index.
func nameSnake(s *VanillaSiteswap) (string, bool) {
	n := s.Period()
	if n < 3 || n%2 == 0 {
		return "", false
	}
	height := s.heights[0]
	if height == 0 {
		return "", false
	}
	for i, h := range s.heights {
		if i%2 == 0 {
			if h != height {
				return "", false
			}
		} else if h != 0 {
			return "", false
		}
	}
	return fmt.Sprintf("%d ball snake", s.props), true
}

// nameUpFlash matches siteswaps where every prop is thrown consecutively to
// the full period height, followed by two or more empty (zero) beats, e.g.
// 55500 (three 5s, then two 0s in a period-5 pattern).
func nameUpFlash(s *VanillaSiteswap) (string, bool) {
	_, zeros, ok := flashBlock(s)
	if !ok || zeros < 2 {
		return "", false
	}
	return fmt.Sprintf("%d ball %d up flash", s.props, s.props), true
}

// nameWithAHole matches siteswaps where every prop is thrown consecutively
// to the full period height, followed by exactly one empty (zero) beat, e.g.
// 666660 (five 6s, then one 0 in a period-6 pattern).
func nameWithAHole(s *VanillaSiteswap) (string, bool) {
	high, zeros, ok := flashBlock(s)
	if !ok || zeros != 1 {
		return "", false
	}
	return fmt.Sprintf("%s with a hole", high.String()), true
}

// flashBlock reports whether the siteswap consists of a block of throws all
// equal to the period, followed by a block of zero throws (in some
// rotation), returning the nonzero height and the number of zero throws.
func flashBlock(s *VanillaSiteswap) (height Height, zeros int, ok bool) {
	n := s.Period()
	period := Height(n)
	nonZero := 0
	for _, h := range s.heights {
		switch h {
		case 0:
			zeros++
		case period:
			nonZero++
		default:
			return 0, 0, false
		}
	}
	if nonZero == 0 || zeros == 0 {
		return 0, 0, false
	}
	return period, zeros, true
}

// nameHighLowFountain matches period-4, even-props siteswaps made up of two
// throws two higher than props and two throws two lower, e.g. 8844 (props
// 6: two 8s, two 4s). Fountain naming requires an even prop count, since a
// fountain is two interleaved columns, one per hand.
func nameHighLowFountain(s *VanillaSiteswap) (string, bool) {
	if s.Period() != 4 || s.props%2 != 0 {
		return "", false
	}
	high, low := Height(s.props+2), Height(s.props-2)
	var highs, lows int
	for _, h := range s.heights {
		switch h {
		case high:
			highs++
		case low:
			lows++
		default:
			return "", false
		}
	}
	if highs != 2 || lows != 2 {
		return "", false
	}
	return fmt.Sprintf("%d ball high-low fountain", s.props), true
}

// nameHighLow matches siteswaps made entirely of throws strictly above or
// strictly below props (none equal to props), e.g. 744 (props 5: one throw
// above, two below).
func nameHighLow(s *VanillaSiteswap) (string, bool) {
	if s.Period() < 3 {
		return "", false
	}
	props := Height(s.props)
	var highs, lows int
	for _, h := range s.heights {
		switch {
		case h > props:
			highs++
		case h < props:
			lows++
		default:
			return "", false
		}
	}
	if highs == 0 || lows == 0 {
		return "", false
	}
	return fmt.Sprintf("%d ball %d high %d low", s.props, highs, lows), true
}

// Synchronous patterns are named by their own matchers, below.

// syncNameMatcher checks whether a two-handed synchronous pattern belongs
// to a named pattern family and, if so, returns its name.
type syncNameMatcher func(*pattern) (string, bool)

var syncNameMatchers = []syncNameMatcher{
	nameSyncFountainOrWimpy,
	nameSyncHalfShower,
	nameSyncBox,
	nameSprung,
}

// name returns the name of the pattern.
// Only plain two-handed synchronous solos are named; passing and multiplex
// patterns are not covered yet, nor a pattern with a tossed 2 (2T), which
// the names' patterns hold: (4x,2T)* is not the box.
func (p *pattern) name() string {
	if p.handsPer != 2 || p.jugglers() != 1 || p.multiplex() > 1 || p.poly() || p.anyTossed() {
		return ""
	}
	for _, match := range syncNameMatchers {
		if name, ok := match(p); ok {
			return name
		}
	}
	return ""
}

// syncThrow is a throw of a sync pattern as the names read it: its height
// and whether it crosses to the other hand.
type syncThrow struct {
	height  Height
	crossed bool
}

// syncHandThrow returns the single throw made by the given hand on the given
// notation beat, and whether exactly one throw exists there (no multiplex,
// no gap).
func syncHandThrow(p *pattern, beat, hand int) (syncThrow, bool) {
	if beat >= p.notationPeriod() || hand >= p.hands {
		return syncThrow{}, false
	}
	ts := p.throws[beat*p.step][hand]
	if len(ts) != 1 {
		return syncThrow{}, false
	}
	return syncThrow{height: ts[0].height, crossed: ts[0].to != hand}, true
}

// nameSyncFountainOrWimpy matches period-1 sync siteswaps where both hands
// throw the same height: straight throws make a "sync fountain" (e.g.
// (4,4)), crossed throws make a "wimpy" (e.g. (4x,4x)).
func nameSyncFountainOrWimpy(p *pattern) (string, bool) {
	if p.notationPeriod() != 1 {
		return "", false
	}
	h0, ok0 := syncHandThrow(p, 0, 0)
	h1, ok1 := syncHandThrow(p, 0, 1)
	if !ok0 || !ok1 || h0.height != h1.height {
		return "", false
	}
	switch {
	case !h0.crossed && !h1.crossed:
		return fmt.Sprintf("%d ball sync fountain", p.props()), true
	case h0.crossed && h1.crossed:
		return fmt.Sprintf("%d ball wimpy", p.props()), true
	default:
		return "", false
	}
}

// nameSyncHalfShower matches period-1 sync siteswaps where both hands cross,
// throwing two different heights, e.g. (6x,4x).
func nameSyncHalfShower(p *pattern) (string, bool) {
	if p.notationPeriod() != 1 {
		return "", false
	}
	h0, ok0 := syncHandThrow(p, 0, 0)
	h1, ok1 := syncHandThrow(p, 0, 1)
	if !ok0 || !ok1 || !h0.crossed || !h1.crossed || h0.height == h1.height {
		return "", false
	}
	return fmt.Sprintf("%d ball half shower", p.props()), true
}

// nameSyncBox matches the period-2 sync "box" pattern: one hand throws
// straight while the other crosses, then the two hands swap roles on the
// next beat, e.g. (4,2x)(2x,4).
func nameSyncBox(p *pattern) (string, bool) {
	if p.notationPeriod() != 2 {
		return "", false
	}
	a0, ok := syncHandThrow(p, 0, 0)
	if !ok {
		return "", false
	}
	a1, ok := syncHandThrow(p, 0, 1)
	if !ok {
		return "", false
	}
	b0, ok := syncHandThrow(p, 1, 0)
	if !ok {
		return "", false
	}
	b1, ok := syncHandThrow(p, 1, 1)
	if !ok {
		return "", false
	}
	// beat 0: one hand straight, the other crossed; beat 1: roles swapped,
	// same pair of heights.
	if a0.crossed == a1.crossed || b0.crossed == b1.crossed {
		return "", false
	}
	if a0.crossed == b0.crossed || a1.crossed == b1.crossed {
		return "", false
	}
	if a0.height != b1.height || a1.height != b0.height {
		return "", false
	}
	return fmt.Sprintf("%d ball box", p.props()), true
}

// nameSprung names a sprung pattern (see Sprung) after the async pattern it
// is the sprung version of, with the usual extra prop 2x: (6x,2x)* is a "4
// ball sprung cascade", as 3 is a cascade. An async pattern with no name of
// the kind "N ball <kind>" is given by its notation, in its usual rotation:
// "4 ball sprung 423". It comes last, so the box, the sprung 2, keeps its own
// name.
func nameSprung(p *pattern) (string, bool) {
	for start := range 2 {
		heights, err := desprungHeights(p, DefaultSprungFiller, start)
		if err != nil || len(heights) == 0 {
			continue
		}
		async := Vanilla(shortestRepeat(heights)...)
		if async.Validate() != nil {
			continue
		}
		kind := async.Normalize().String()
		if count, rest, ok := strings.Cut(async.Name(), " ball "); ok && isDigits(count) {
			kind = rest
		}
		return fmt.Sprintf("%d ball sprung %s", p.props(), kind), true
	}
	return "", false
}

func isDigits(s string) bool {
	return s != "" && strings.Trim(s, "0123456789") == ""
}
