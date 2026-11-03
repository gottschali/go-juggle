package siteswap

import "fmt"

// syncNameMatcher checks whether a two-handed synchronous pattern belongs
// to a named pattern family and, if so, returns its name.
type syncNameMatcher func(*pattern) (string, bool)

var syncNameMatchers = []syncNameMatcher{
	nameSyncFountainOrWimpy,
	nameSyncHalfShower,
	nameSyncBox,
}

// name returns the name of the pattern.
// Only plain two-handed synchronous solos are named; passing and multiplex
// patterns are not covered yet.
func (p *pattern) name() string {
	if p.handsPer != 2 || p.jugglers() != 1 || p.multiplex() > 1 {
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
