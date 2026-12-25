package siteswap

import (
	"fmt"
	"maps"
	"slices"
)

// Retime maps each hand's nonzero throws in order onto a new rhythm while
// preserving their landing targets (ADR 0006). Recompute heights from the
// new times and reject landings at or before release.
//
// Try every starting offset for each hand, with the busier hand on the
// faster rhythm. Return distinct canonical patterns in sorted order.
func Retime(notation string, rhythm Polyrhythm) ([]*Siteswap, error) {
	v, p, err := read(notation)
	if err != nil {
		return nil, err
	}
	if v != nil {
		p = v.pattern()
	}
	switch {
	case p.poly():
		return nil, fmt.Errorf("%s is a polyrhythm already", notation)
	case p.jugglers() != 1:
		return nil, fmt.Errorf("only one juggler's patterns are re-timed")
	case p.multiplex() > 1:
		return nil, fmt.Errorf("multiplex patterns are not re-timed")
	}
	if p.handsPer == 1 {
		p = p.twoHanded()
	}

	// each hand's throws in time order, and where each is in its hand's
	type site struct{ t, hand int }
	var order [2][]int
	position := map[site]int{}
	for t, beat := range p.throws {
		for hand, throws := range beat {
			if len(throws) > 0 {
				position[site{t, hand}] = len(order[hand])
				order[hand] = append(order[hand], t)
			}
		}
	}
	n := [2]int{len(order[0]), len(order[1])}
	if n[0] == n[1] {
		return nil, fmt.Errorf("both hands throw %s a period: a polyrhythm needs one to throw more", times(n[0]))
	}
	if rhythm.Fast <= rhythm.Slow || rhythm.Slow < 1 {
		return nil, fmt.Errorf("a rhythm is the faster hand's throws to the slower's, like 3:2, not %s", rhythm)
	}
	g := gcd(rhythm.Fast, rhythm.Slow)
	a, b := rhythm.Fast/g, rhythm.Slow/g
	fast := 0
	if n[1] > n[0] {
		fast = 1
	}
	cycles := n[fast] / a
	if n[fast] != a*cycles || n[1-fast] != b*cycles {
		return nil, fmt.Errorf("the hands throw %d and %d times a period, which is not %d:%d",
			max(n[0], n[1]), min(n[0], n[1]), a, b)
	}
	unit := polyUnit(b)
	cycle := 2 * a * unit
	period := cycles * cycle
	every := [2]int{}
	every[fast], every[1-fast] = 2*unit, cycle/b

	// timeOf is when a hand's k-th throw, counted on from the first of the
	// period and past it, is made once its first is moved by shift throws
	timeOf := func(hand, k, shift int) int {
		k -= shift
		laps := k / n[hand]
		if k < 0 && k%n[hand] != 0 {
			laps--
		}
		return (k-laps*n[hand])*every[hand] + laps*period
	}

	found := map[string]*Siteswap{}
	for shift0 := range n[0] {
		for shift1 := range n[1] {
			shift := [2]int{shift0, shift1}
			q := newPolyPattern(period, cycle, unit)
			ok := true
			for t, beat := range p.throws {
				for hand, throws := range beat {
					if len(throws) == 0 {
						continue
					}
					th := throws[0]
					land := t + int(th.height)
					k := position[site{t, hand}]
					kl := position[site{land % p.period, th.to}] + land/p.period*n[th.to]
					from := timeOf(hand, k, shift[hand])
					height := timeOf(th.to, kl, shift[th.to]) - from
					if height <= 0 {
						ok = false
						break
					}
					from = (from%period + period) % period
					q.sites[from][hand] = true
					q.add(from, hand, patternThrow{height: Height(height), to: th.to, tossed: th.tossed})
				}
				if !ok {
					break
				}
			}
			if !ok || q.validate() != nil {
				continue
			}
			c := q.canonicalRotation()
			if key := c.String(); found[key] == nil {
				found[key] = c.dump()
			}
		}
	}
	return slices.SortedFunc(maps.Values(found), byNotation), nil
}

// twoHanded is a one-handed (async) pattern with its two hands apart: the
// even beats the right hand's, the odd the left's, over an even number of
// beats, so that each hand's throws can be followed.
func (p *pattern) twoHanded() *pattern {
	n := p.period
	if n%2 == 1 {
		n *= 2
	}
	q := newPattern(n, 2)
	for t := range n {
		for _, th := range p.throws[t%p.period][0] {
			q.add(t, t%2, patternThrow{height: th.height, to: (t + int(th.height)) % 2, tossed: th.tossed})
		}
	}
	return q
}

// times writes how many times: once, twice, 3 times.
func times(n int) string {
	switch n {
	case 1:
		return "once"
	case 2:
		return "twice"
	}
	return fmt.Sprintf("%d times", n)
}
