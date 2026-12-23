package siteswap

// dual returns the dual of a solo async pattern, multiplex or not. For b
// props caught at most m at a time, each beat is filled up to m throws
// with 0s, each throw t becomes 2b/m - t, and the beats are read
// backwards: 552 becomes 633, and [43]23 becomes [41][42]1. Without
// multiplex that is the familiar 2b - t.
//
// The dual has as many props and its own dual is the pattern again. There
// is none (false) for a sync, passing or polyrhythmic pattern, when m does
// not divide 2b, when a throw is higher than 2b/m (its dual would be
// negative), or when the dual catches fewer than m at a time (its own dual
// would be taken with another m, so not give the pattern back).
func (p *pattern) dual() (*pattern, bool) {
	if p.hands != 1 || p.poly() {
		return nil, false
	}
	m, b := p.multiplex(), p.props()
	if 2*b%m != 0 {
		return nil, false
	}
	h := 2 * b / m
	if p.maxHeight() > h {
		return nil, false
	}
	d := newPattern(p.period, 1)
	for t, beat := range p.throws {
		throws := beat[0]
		for k := range m {
			var th Height
			if k < len(throws) {
				th = throws[k].height
			}
			d.add(p.period-1-t, 0, patternThrow{height: Height(h) - th})
		}
	}
	if d.multiplex() != m {
		return nil, false
	}
	return d, true
}

// dualNotation is the pattern's dual in its canonical form, or "" when it
// has none.
func (p *pattern) dualNotation() string {
	d, ok := p.dual()
	if !ok {
		return ""
	}
	return d.canonical().String()
}
