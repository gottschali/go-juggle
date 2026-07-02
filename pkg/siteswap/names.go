package siteswap

import "fmt"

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
	}
	return "", false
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
