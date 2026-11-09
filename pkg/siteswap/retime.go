package siteswap

import (
	"fmt"
	"slices"
	"strings"
)

// Retime moves a pattern onto the beats of a rhythm (ADR 0006). Which throw
// lands where makes a pattern valid, not when the throws are made, so a
// pattern can be juggled on other beats: each hand's throws, in their
// order, go to that hand's beats of the rhythm, and every value is worked
// out afresh from the new times. That stays a pattern as long as every
// throw still lands after it is made.
//
// The empty beats (0s) are dropped first, so a sync pattern whose hands
// throw 4 and 3 times in its period moves onto 4:3; the hand that throws
// more becomes the faster. Each hand's first throw can be put on the
// rhythm's first beat in as many ways as the hand throws, so every way is
// tried, and the distinct patterns that come out are returned, in their
// canonical form, sorted.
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
			q := newPattern(period, 2)
			q.step, q.handsPer, q.unit = cycle, 2, unit
			q.sites = make([][]bool, period)
			for t := range q.sites {
				q.sites[t] = make([]bool, 2)
			}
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
					q.add(from, hand, patternThrow{height: Height(height), to: th.to})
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
	res := slices.Collect(func(yield func(*Siteswap) bool) {
		for _, s := range found {
			if !yield(s) {
				return
			}
		}
	})
	slices.SortFunc(res, func(x, y *Siteswap) int { return strings.Compare(x.Notation, y.Notation) })
	return res, nil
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
			q.add(t, t%2, patternThrow{height: th.height, to: (t + int(th.height)) % 2})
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
