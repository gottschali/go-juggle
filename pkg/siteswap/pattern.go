package siteswap

import (
	"fmt"
	"strings"
)

// pattern is any siteswap as throws in time: the one model every notation
// compiles to, so an analysis written against it holds for all of them.
// VanillaSiteswap keeps its own faster code, which tests check against
// this.
//
// Time is counted in beats, and a throw of height h lands h beats after
// it is made, in any notation: a sync pair (4,4) takes two beats, the
// second empty, and an asterisk is spelled out as its mirrored half. A
// pattern has as few hands as its notation needs: one for a vanilla or
// multiplex siteswap, two for sync, one per juggler for async passing and
// two per juggler for sync passing.
type pattern struct {
	period int
	hands  int
	// step is how many beats apart the hands throw: 2 for sync, else 1.
	step int
	// throws[beat][hand] are the props thrown there: several for a
	// multiplex, none for an empty hand.
	throws [][][]patternThrow
}

// patternThrow is one prop thrown: it lands in hand to, height beats later.
type patternThrow struct {
	height Height
	to     int
}

func newPattern(period, hands int) *pattern {
	p := &pattern{period: period, hands: hands, step: 1, throws: make([][][]patternThrow, period)}
	for t := range p.throws {
		p.throws[t] = make([][]patternThrow, hands)
	}
	return p
}

// add records a throw from hand on beat; a 0 is an empty hand and adds none.
func (p *pattern) add(beat, hand int, t patternThrow) {
	if t.height > 0 {
		p.throws[beat][hand] = append(p.throws[beat][hand], t)
	}
}

// pattern is the siteswap's one hand throwing on every beat.
func (s *VanillaSiteswap) pattern() *pattern {
	p := newPattern(s.Period(), 1)
	for beat, h := range s.heights {
		p.add(beat, 0, patternThrow{height: h})
	}
	return p
}

// pattern places the siteswap's throws in time. A throw goes to the hand
// on its own side unless it crosses (x), and to the same juggler unless it
// is passed (p), to the next one.
func (s *MultiHandedSiteswap) pattern() (*pattern, error) {
	first := prefixSum(s.jugglerHands)
	hands := first[len(s.jugglerHands)]
	scale := 1
	if s.flags.Sync {
		scale = 2
		for j, n := range s.jugglerHands {
			if n != 2 {
				return nil, fmt.Errorf("juggler %d juggles async among sync jugglers", j+1)
			}
		}
	}
	halves := 1
	if s.flags.asterisk {
		if !s.flags.Sync {
			return nil, fmt.Errorf("an asterisk repeats a sync pattern with the hands swapped")
		}
		halves = 2
	}
	// mirror is a hand's counterpart on its juggler's other side.
	mirror := func(hand int) int {
		for j := len(first) - 2; j >= 0; j-- {
			if hand >= first[j] {
				return first[j] + s.jugglerHands[j] - 1 - (hand - first[j])
			}
		}
		return hand
	}
	p := newPattern(len(s.beats)*scale*halves, hands)
	p.step = scale
	for i, beat := range s.beats {
		for _, handThrows := range beat {
			for _, t := range handThrows {
				from := first[t.source.juggler] + t.source.hand
				juggler := t.source.juggler
				if t.passed {
					juggler = (juggler + 1) % s.jugglers
				}
				side := min(t.source.hand, s.jugglerHands[juggler]-1)
				if t.crossed {
					side = s.jugglerHands[juggler] - 1 - side
				}
				to := first[juggler] + side
				p.add(i*scale, from, patternThrow{height: t.height, to: to})
				if halves == 2 {
					p.add((len(s.beats)+i)*scale, mirror(from), patternThrow{height: t.height, to: mirror(to)})
				}
			}
		}
	}
	return p, nil
}

// validate checks that on every beat each hand catches as many props as it
// throws: no two props land in a hand that throws one (a collision), and
// none lands in a hand with nothing to throw, or leaves one with nothing
// to catch. It holds for multiplex throws and passes alike.
func (p *pattern) validate() error {
	caught := make([][]int, p.period)
	for t := range caught {
		caught[t] = make([]int, p.hands)
	}
	for t, beat := range p.throws {
		for _, throws := range beat {
			for _, th := range throws {
				caught[(t+int(th.height))%p.period][th.to]++
			}
		}
	}
	for t, beat := range p.throws {
		for hand, throws := range beat {
			if n := caught[t][hand]; n != len(throws) {
				where := fmt.Sprintf("on beat %d", t+1)
				if p.hands > 1 {
					where += fmt.Sprintf(" in hand %d", hand+1)
				}
				return fmt.Errorf("%s: %d caught, %d thrown", where, n, len(throws))
			}
		}
	}
	return nil
}

// patternState is where the props in the air land: for every hand, how
// many land on each coming beat, the current one first. With one hand and
// no multiplex it is the vanilla state, a count of 0 or 1 per beat.
type patternState [][]int

func (st patternState) String() string {
	hands := make([]string, len(st))
	for h, counts := range st {
		hands[h] = strings.Trim(strings.Join(strings.Fields(fmt.Sprint(counts)), ""), "[]")
	}
	return strings.Join(hands, "|")
}

// maxHeight is the highest throw, how far ahead a state reaches.
func (p *pattern) maxHeight() int {
	h := 0
	for _, beat := range p.throws {
		for _, throws := range beat {
			for _, th := range throws {
				h = max(h, int(th.height))
			}
		}
	}
	return h
}

// states returns the state before the throws of each beat. As the pattern
// has been juggled forever, a beat's state is read off the throws of the
// beats before it: one made k beats ago with height h lands h - k beats
// from now.
func (p *pattern) states() []patternState {
	height := p.maxHeight()
	states := make([]patternState, p.period)
	for t := range states {
		st := make(patternState, p.hands)
		for h := range st {
			st[h] = make([]int, height)
		}
		for k := 1; k <= height; k++ {
			for _, throws := range p.throws[((t-k)%p.period+p.period)%p.period] {
				for _, th := range throws {
					if int(th.height) >= k {
						st[th.to][int(th.height)-k]++
					}
				}
			}
		}
		states[t] = st
	}
	return states
}

// prime reports whether the pattern passes through no state twice in a
// period, so it is no two shorter patterns joined at a shared state.
func (p *pattern) prime() bool {
	seen := map[string]bool{}
	for _, st := range p.states() {
		key := fmt.Sprint([][]int(st))
		if seen[key] {
			return false
		}
		seen[key] = true
	}
	return true
}

// multiplex is the most props a hand throws at once: 1 without multiplex.
func (p *pattern) multiplex() int {
	m := 1
	for _, beat := range p.throws {
		for _, throws := range beat {
			m = max(m, len(throws))
		}
	}
	return m
}

// ground reports whether a state's props land as early as they can: each
// hand catches up to the pattern's multiplex size on every beat it throws
// on, and the props fill those catches in time order, none landing while
// an earlier catch is left free. With one hand and no multiplex that is
// the vanilla ground state, 111. For multiplex the notion is loose: 22 is
// the ground state of four props in a duplex pattern, 211 is not.
func (p *pattern) ground(st patternState) bool {
	free := false // an earlier catch was left free
	for i := range st[0] {
		total := 0
		for _, counts := range st {
			total += counts[i]
		}
		if i%p.step != 0 {
			if total > 0 {
				return false
			}
			continue
		}
		if total > 0 && free {
			return false
		}
		if total < p.hands*p.multiplex() {
			free = true
		}
	}
	return true
}

// excited reports whether the pattern never passes through a ground state
// on a beat its hands throw on.
func (p *pattern) excited() bool {
	for t, st := range p.states() {
		if t%p.step == 0 && p.ground(st) {
			return false
		}
	}
	return true
}
