package siteswap

import "fmt"

// syncNameMatcher checks whether a two-handed synchronous siteswap belongs
// to a named pattern family and, if so, returns its name.
type syncNameMatcher func(*MultiHandedSiteswap) (string, bool)

var syncNameMatchers = []syncNameMatcher{
	nameSyncFountainOrWimpy,
	nameSyncHalfShower,
	nameSyncBox,
}

// Name returns the name of the siteswap.
// Only plain two-handed synchronous solos are named; passing and multiplex
// patterns are not covered yet.
func (s *MultiHandedSiteswap) Name() string {
	if !s.flags.Sync || s.flags.Passing || s.flags.Multiplex || s.jugglers != 1 {
		return ""
	}
	for _, match := range syncNameMatchers {
		if name, ok := match(s); ok {
			return name
		}
	}
	return ""
}

// syncHandThrow returns the single throw made by the given hand on the given
// beat, and whether exactly one throw exists there (no multiplex, no gap).
func syncHandThrow(s *MultiHandedSiteswap, beat, hand int) (generalThrow, bool) {
	if beat >= len(s.beats) || hand >= len(s.beats[beat]) {
		return generalThrow{}, false
	}
	ts := s.beats[beat][hand]
	if len(ts) != 1 {
		return generalThrow{}, false
	}
	return ts[0], true
}

// nameSyncFountainOrWimpy matches period-1 sync siteswaps where both hands
// throw the same height: straight throws make a "sync fountain" (e.g.
// (4,4)), crossed throws make a "wimpy" (e.g. (4x,4x)).
func nameSyncFountainOrWimpy(s *MultiHandedSiteswap) (string, bool) {
	if s.Period() != 1 {
		return "", false
	}
	h0, ok0 := syncHandThrow(s, 0, 0)
	h1, ok1 := syncHandThrow(s, 0, 1)
	if !ok0 || !ok1 || h0.height != h1.height {
		return "", false
	}
	switch {
	case !h0.crossed && !h1.crossed:
		return fmt.Sprintf("%d ball sync fountain", s.props), true
	case h0.crossed && h1.crossed:
		return fmt.Sprintf("%d ball wimpy", s.props), true
	default:
		return "", false
	}
}

// nameSyncHalfShower matches period-1 sync siteswaps where both hands cross,
// throwing two different heights, e.g. (6x,4x).
func nameSyncHalfShower(s *MultiHandedSiteswap) (string, bool) {
	if s.Period() != 1 {
		return "", false
	}
	h0, ok0 := syncHandThrow(s, 0, 0)
	h1, ok1 := syncHandThrow(s, 0, 1)
	if !ok0 || !ok1 || !h0.crossed || !h1.crossed || h0.height == h1.height {
		return "", false
	}
	return fmt.Sprintf("%d ball half shower", s.props), true
}

// nameSyncBox matches the period-2 sync "box" pattern: one hand throws
// straight while the other crosses, then the two hands swap roles on the
// next beat, e.g. (4,2x)(2x,4).
func nameSyncBox(s *MultiHandedSiteswap) (string, bool) {
	if s.Period() != 2 {
		return "", false
	}
	a0, ok := syncHandThrow(s, 0, 0)
	if !ok {
		return "", false
	}
	a1, ok := syncHandThrow(s, 0, 1)
	if !ok {
		return "", false
	}
	b0, ok := syncHandThrow(s, 1, 0)
	if !ok {
		return "", false
	}
	b1, ok := syncHandThrow(s, 1, 1)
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
	return fmt.Sprintf("%d ball box", s.props), true
}
