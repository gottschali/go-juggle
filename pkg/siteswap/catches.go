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

// CatchesPerPeriod is the number of catches in one period of the pattern
// (one "round"), counting every prop of a multiplex throw: [43]14 makes 4
// a round, (4,4) makes 2, (4,2x)(2x,4) makes 4. Gaps (0) and holds (an
// uncrossed 2) are left out.
func (s *MultiHandedSiteswap) CatchesPerPeriod() int {
	n := 0
	for _, beat := range s.beats {
		for _, handThrows := range beat {
			for _, t := range handThrows {
				if t.height != 0 && !isHold(t.height, t.crossed || t.passed) {
					n++
				}
			}
		}
	}
	return n
}
