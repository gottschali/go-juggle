package siteswap

import (
	"cmp"
	"slices"
)

// This file follows the props of a pattern: which prop is thrown at every
// throw, and so the exact path of each one. Three notions are kept apart:
//
//   - A site orbit is a cycle of the landing permutation, taken on the
//     beats of one period: notation only, it knows nothing of hands or of
//     how many props share it. 741 has one site orbit and four props.
//   - A prop path is what one physical prop does: it has a side, so an
//     even pattern can keep an orbit in one hand, and an odd one swaps the
//     hands every period.
//   - The full period is how long until every prop is back in the slot it
//     started in, hand and all.
//
// Props are the same to the audience, so a hand that catches several at
// once (a multiplex) can throw them in any order; the paths follow one
// convention: the prop thrown first is thrown first again, props thrown
// together keep their order of hand and throw, and they are matched to the
// throws of the beat as written. It changes which prop is which, and so
// the full period of a multiplex, never the pattern. Vanilla and sync
// patterns have a single choice.

// Flight is one throw of one prop.
type Flight struct {
	Beat   int    `json:"beat" doc:"Beat the prop is thrown on, counted from the start of the pattern"`
	Hand   int    `json:"hand" doc:"Hand that throws it. Each juggler has two, right (even) then left"`
	Index  int    `json:"index,omitempty" doc:"Which of the hand's throws on that beat, for a multiplex"`
	Height Height `json:"height" doc:"Beats until it lands"`
	To     int    `json:"to" doc:"Hand that catches it"`
	Prop   int    `json:"prop" doc:"Which prop it is, 0 to props-1, in the order the props are caught from beat 0 on"`
	Orbit  int    `json:"orbit" doc:"The site orbit of the throw"`
	Label  string `json:"label,omitempty" doc:"The throw as written, where its height is not: a polyrhythm's value, 5¹⁄₃, its height being on a finer grid"`
	Tossed bool   `json:"tossed,omitempty" doc:"Written with a T: thrown and caught again where its height alone would have it held, a 2T rather than a 2"`
}

// slot is a throw of the pattern in time: the beat, the pattern's hand
// and which of the hand's throws.
type slot struct{ beat, hand, index int }

// sides is how many physical hands a pattern hand stands for: an async
// juggler's one hand alternates between right and left, a sync hand stays.
func (p *pattern) sides() int {
	if p.handsPer == 1 {
		return 2
	}
	return 1
}

// span is how many beats until the hands are back where they started:
// the period, doubled when an async pattern swaps its hands every period.
func (p *pattern) span() int {
	if p.sides() == 2 && p.period%2 == 1 {
		return 2 * p.period
	}
	return p.period
}

// physicalHand is the hand of the juggler that throws or catches with the
// pattern's hand on a beat.
func (p *pattern) physicalHand(beat, hand int) int {
	s := p.sides()
	return hand*s + ((beat%s)+s)%s
}

// throwAt is the throw of a slot.
func (p *pattern) throwAt(s slot) patternThrow {
	return p.throws[s.beat%p.period][s.hand][s.index]
}

// slots lists every throw on a cycle of m beats, in order.
func (p *pattern) slots(m int) []slot {
	var out []slot
	for t := range m {
		for hand, throws := range p.throws[t%p.period] {
			for k := range throws {
				out = append(out, slot{t, hand, k})
			}
		}
	}
	return out
}

// succession maps every throw on a cycle of m beats to the throw its prop
// makes next, for m the period or the span. See the convention above.
func (p *pattern) succession(m int) map[slot]slot {
	type landing struct{ beat, hand int }
	incoming := map[landing][]slot{}
	for _, s := range p.slots(m) {
		th := p.throwAt(s)
		to := landing{(s.beat + int(th.height)) % m, th.to}
		incoming[to] = append(incoming[to], s)
	}
	next := make(map[slot]slot, len(p.slots(m)))
	for to, from := range incoming {
		// thrown earlier is landing the same beat from higher up
		slices.SortFunc(from, func(a, b slot) int {
			return cmp.Or(
				-cmp.Compare(p.throwAt(a).height, p.throwAt(b).height),
				cmp.Compare(a.hand, b.hand),
				cmp.Compare(a.index, b.index),
			)
		})
		out := p.throws[to.beat%p.period][to.hand]
		for i, s := range from {
			if i < len(out) { // else the pattern is invalid
				next[s] = slot{to.beat, to.hand, i}
			}
		}
	}
	return next
}

// siteOrbits finds the cycles of the landing permutation on the beats of
// one period, numbered by the first throw of each, each as its throws in
// the order a prop makes them. orbitOf says which cycle every throw is in.
func (p *pattern) siteOrbits() (orbitOf map[slot]int, cycles [][]slot) {
	next := p.succession(p.period)
	orbitOf = make(map[slot]int, len(next))
	for _, s := range p.slots(p.period) {
		if _, seen := orbitOf[s]; seen {
			continue
		}
		var cycle []slot
		for c := s; ; c = next[c] {
			if _, seen := orbitOf[c]; seen {
				break
			}
			orbitOf[c] = len(cycles)
			cycle = append(cycle, c)
		}
		cycles = append(cycles, cycle)
	}
	return orbitOf, cycles
}

// singleOrbit reports whether all the sites lie on one orbit, as
// VanillaSiteswap.IsSingleOrbit does for vanilla: a hand left empty is an
// orbit of its own, as a vanilla 0 is, so only the empty pattern 0 is
// single-orbit with one. A multiplex never is.
func (p *pattern) singleOrbit() bool {
	if p.multiplex() > 1 {
		return false
	}
	orbits := 0
	for t, beat := range p.throws {
		for hand, throws := range beat {
			if len(throws) == 0 && p.site(t, hand) {
				orbits++
			}
		}
	}
	_, cycles := p.siteOrbits()
	return orbits+len(cycles) == 1
}

// orbitNotations writes each site orbit of a solo async pattern as the
// heights of its throws in the rotation that starts highest, 51 for the 5
// and the 1 of 531. Any other pattern's orbit is the pattern with only that
// orbit's throws, the rest of its hands empty, where the heights alone
// would not say which hand throws what: (4,0)(0,0), (0,2x)* and (0,0)(0,4)
// for (4,2x)*, ({4,4,4},{0,0}) for the 4s of ({4,4,4},{6,6}).
func (p *pattern) orbitNotations() []string {
	_, cycles := p.siteOrbits()
	out := make([]string, len(cycles))
	if p.handsPer != 1 || p.jugglers() > 1 {
		for i, cycle := range cycles {
			out[i] = p.only(cycle).String()
		}
		return out
	}
	for i, cycle := range cycles {
		heights := make([]Height, len(cycle))
		for j, s := range cycle {
			heights[j] = p.throwAt(s).height
		}
		best := heights
		for r := 1; r < len(heights); r++ {
			if rot := slices.Concat(heights[r:], heights[:r]); slices.Compare(rot, best) > 0 {
				best = rot
			}
		}
		out[i] = joinHeights(best)
	}
	return out
}

// only is the pattern with just the throws of the given slots, its other
// hands empty: on the same beats, so it lines up with the pattern. A
// multiplex keeps the order it is written in, which decides where its
// props go next and so its orbits.
func (p *pattern) only(slots []slot) *pattern {
	q := p.part(p.throwingBeats())
	for _, beat := range q.throws {
		for hand := range beat {
			beat[hand] = nil
		}
	}
	slots = slices.Clone(slots)
	slices.SortFunc(slots, func(a, b slot) int { return cmp.Compare(a.index, b.index) })
	for _, s := range slots {
		q.throws[s.beat][s.hand] = append(q.throws[s.beat][s.hand], p.throwAt(s))
	}
	return q
}

// inAir is a prop in the air at the moment a window of the pattern starts,
// as the throw that sent it and when.
type inAir struct {
	from slot
	at   int // the beat it was thrown, before the window
}

// state lists the props in the air at beat start, in the order they are
// caught: by when, then by hand, then by when they were thrown.
func (p *pattern) state(start int) []inAir {
	span := p.span()
	var out []inAir
	for at := start - p.maxHeight(); at < start; at++ {
		beat := ((at % span) + span) % span
		for hand, throws := range p.throws[beat%p.period] {
			for k, th := range throws {
				if at+int(th.height) >= start {
					out = append(out, inAir{slot{beat, hand, k}, at})
				}
			}
		}
	}
	slices.SortStableFunc(out, func(a, b inAir) int {
		ta, tb := p.throwAt(a.from), p.throwAt(b.from)
		return cmp.Or(
			cmp.Compare(a.at+int(ta.height), b.at+int(tb.height)),
			cmp.Compare(ta.to, tb.to),
			cmp.Compare(a.at, b.at),
			cmp.Compare(a.from.hand, b.from.hand),
			cmp.Compare(a.from.index, b.from.index),
		)
	})
	return out
}

// flights follows every prop from beat 0 up to (not including) beat
// beats: each throw of the pattern in that time, in order of beat, hand
// and index.
func (p *pattern) flights(beats int) []Flight {
	orbitOf, _ := p.siteOrbits()
	next := p.succession(p.span())
	var out []Flight
	for prop, air := range p.state(0) {
		cur := next[air.from]
		at := air.at + int(p.throwAt(air.from).height)
		for at < beats {
			th := p.throwAt(cur)
			out = append(out, Flight{
				Beat:   at,
				Hand:   p.physicalHand(at, cur.hand),
				Index:  cur.index,
				Height: th.height,
				To:     p.physicalHand(at+int(th.height), th.to),
				Prop:   prop,
				Orbit:  orbitOf[slot{cur.beat % p.period, cur.hand, cur.index}],
				Tossed: th.tossed,
			})
			at += int(th.height)
			cur = next[cur]
		}
	}
	slices.SortFunc(out, func(a, b Flight) int {
		return cmp.Or(cmp.Compare(a.Beat, b.Beat), cmp.Compare(a.Hand, b.Hand), cmp.Compare(a.Index, b.Index))
	})
	return out
}

// incoming is the throws made before beat 0 that are still in the air at it,
// each with the prop it carries: the pattern as it comes in from the left.
func (p *pattern) incoming() []Flight {
	orbitOf, _ := p.siteOrbits()
	var out []Flight
	for prop, air := range p.state(0) {
		th := p.throwAt(air.from)
		out = append(out, Flight{
			Beat:   air.at,
			Hand:   p.physicalHand(air.at, air.from.hand),
			Index:  air.from.index,
			Height: th.height,
			To:     p.physicalHand(air.at+int(th.height), th.to),
			Prop:   prop,
			Orbit:  orbitOf[slot{air.from.beat % p.period, air.from.hand, air.from.index}],
			Tossed: th.tossed,
		})
	}
	slices.SortFunc(out, func(a, b Flight) int {
		return cmp.Or(cmp.Compare(a.Beat, b.Beat), cmp.Compare(a.Hand, b.Hand), cmp.Compare(a.Index, b.Index))
	})
	return out
}

// fullPeriod is how many beats until every prop is back in the slot it
// started in: the span times how often the props have to swap places
// around until they are back in their own.
func (p *pattern) fullPeriod() int {
	span := p.span()
	start := p.state(0)
	if len(start) == 0 {
		return span
	}
	next := p.succession(span)
	later := p.state(span)
	index := make(map[inAir]int, len(later))
	for i, air := range later {
		index[air] = i
	}
	swap := make([]int, len(start))
	for i, air := range start {
		cur, at := air.from, air.at
		for at+int(p.throwAt(cur).height) < span {
			at += int(p.throwAt(cur).height)
			cur = next[cur]
		}
		swap[i] = index[inAir{cur, at}]
	}
	order := 1
	seen := make([]bool, len(swap))
	for i := range swap {
		length := 0
		for j := i; !seen[j]; j = swap[j] {
			seen[j] = true
			length++
		}
		if length > 0 {
			order = lcm(order, length)
		}
	}
	return span * order
}
