package siteswap

// isHold reports whether a throw of height h, not crossing, is held in
// the hand rather than thrown: a 2 in async notation, or an uncrossed 2
// in sync notation. It isn't caught, so it isn't counted as a catch.
func isHold(h Height, crossed bool) bool {
	return h == 2 && !crossed
}

// CatchesPerPeriod is the number of catches in one period of the pattern
// (one "round"): every throw that lands, so a 0 (an empty hand) and a 2
// (a held prop) are left out. 531 makes 3 catches a round, 441 makes 3,
// 52512 makes 3.
func (s *VanillaSiteswap) CatchesPerPeriod() int {
	n := 0
	for _, h := range s.heights {
		if h != 0 && !isHold(h, false) {
			n++
		}
	}
	return n
}

// catchesPerPeriod is the number of catches in one period of the pattern
// (one "round"), counting every prop of a multiplex throw: [43]14 makes 4
// a round, (4,4) makes 2, (4,2x)(2x,4) makes 4. Gaps (0) and holds (a 2
// back into the hand it left) are left out; a tossed 2 (2T) is caught, so
// it counts.
//
// A polyrhythm's hands throw at rates of their own, so its hold is a prop
// back into the hand it left on that hand's next throw, whatever its
// height on the grid: the 2 of the faster hand of 3:2, the 3 of the slower.
func (p *pattern) catchesPerPeriod() int {
	n := 0
	for t, beat := range p.throws {
		for hand, throws := range beat {
			for _, th := range throws {
				if th.height == 0 {
					continue
				}
				hold := isHold(th.height, th.to != hand)
				if p.poly() {
					hold = th.to == hand && int(th.height) == p.nextSite(t, hand)
				}
				if !hold || th.tossed {
					n++
				}
			}
		}
	}
	return n
}

// nextSite is how many grid beats after t a polyrhythm's hand next throws.
func (p *pattern) nextSite(t, hand int) int {
	for d := 1; d <= p.period; d++ {
		if p.sites[(t+d)%p.period][hand] {
			return d
		}
	}
	return p.period
}
