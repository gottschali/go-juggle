package siteswap

import (
	"cmp"
	"slices"
)

// at is how many props land in hand i beats from now.
func (st patternState) at(hand, i int) int {
	if i < len(st[hand]) {
		return st[hand][i]
	}
	return 0
}

// groundStates are the states ground accepts for as many props as the
// pattern has, for one juggler's pattern that is no polyrhythm: one, or
// one per way two hands share the props of the last catch.
func (p *pattern) groundStates() []patternState {
	full, rest := p.props()/(p.hands*p.multiplex()), p.props()%(p.hands*p.multiplex())
	ground := func(last ...int) patternState {
		st := make(patternState, p.hands)
		for hand := range st {
			st[hand] = make([]int, full*p.step+1)
			for i := range full {
				st[hand][i*p.step] = p.multiplex()
			}
			st[hand][full*p.step] = last[hand]
		}
		return st
	}
	if p.hands == 1 {
		return []patternState{ground(rest)}
	}
	var grounds []patternState
	for left := min(rest, p.multiplex()); left >= 0 && rest-left <= p.multiplex(); left-- {
		grounds = append(grounds, ground(left, rest-left))
	}
	return grounds
}

// entryExit returns the throws that lead from a ground state to the start
// of an excited pattern, and from there back to one, as
// VanillaSiteswap.Entry and Exit do. Both are empty for a pattern that
// needs none, and for passing patterns and polyrhythms, which have no
// such throws worked out.
func (p *pattern) entryExit() (entry, exit string) {
	in, out := p.entryExitRoutes()
	if in == nil {
		return "", ""
	}
	return in.writeOut(), out.writeOut()
}

// entryExitRoutes are the throws entryExit writes, nil for none.
func (p *pattern) entryExitRoutes() (in, out *pattern) {
	if p.jugglers() > 1 || p.poly() || !p.excited() {
		return nil, nil
	}
	start := p.states()[0]
	for _, ground := range p.groundStates() {
		if q := p.route(ground, start); in == nil || q.period < in.period {
			in = q
		}
		if q := p.route(start, ground); out == nil || q.period < out.period {
			out = q
		}
	}
	return in, out
}

// entryFlights are the throws of the entry, on the beats before 0, each
// with the prop it carries: the props the pattern has in the air at beat 0
// that ground does not, from the hands.
func (p *pattern) entryFlights() []Flight {
	in, _ := p.entryExitRoutes()
	if in == nil {
		return nil
	}
	type site struct{ beat, hand int }
	// what each site from the entry on throws next, to give to its landings
	next := map[site][]Flight{}
	for _, f := range p.incoming() {
		at := site{f.Beat + int(f.Height), f.To}
		next[at] = append(next[at], f)
	}
	var out []Flight
	// from the last beat back, so a throw's landing already has its prop
	for t := in.period - 1; t >= 0; t-- {
		for hand, throws := range in.throws[t] {
			for i, th := range throws {
				beat := t - in.period
				lands := beat + int(th.height)
				f := Flight{
					Beat:   beat,
					Hand:   p.physicalHand(beat, hand),
					Index:  i,
					Height: th.height,
					To:     p.physicalHand(lands, th.to),
				}
				to := site{lands, f.To}
				f.Prop, f.Orbit = next[to][0].Prop, next[to][0].Orbit
				next[to] = next[to][1:]
				from := site{beat, f.Hand}
				next[from] = append(next[from], f)
				out = append(out, f)
			}
		}
	}
	slices.SortFunc(out, func(a, b Flight) int {
		return cmp.Or(cmp.Compare(a.Beat, b.Beat), cmp.Compare(a.Hand, b.Hand), cmp.Compare(a.Index, b.Index))
	})
	return out
}

// route returns the fewest beats of throws that lead from one state to
// another, thrown by the pattern's hands. With k the fewest beats that can
// get there (every prop still in the air after them lands where the target
// has one), each landing the target still misses gets, in time order, the
// earliest prop caught before k, from its own hand if it can.
func (p *pattern) route(from, to patternState) *pattern {
	// how many props the target has landing on a beat, counted from the
	// start of the route, that are not in the air already
	missing := func(k, hand, i int) int { return to.at(hand, i) - from.at(hand, k+i) }
	fits := func(k int) bool {
		for hand := range from {
			for i := range from[hand] {
				if missing(k, hand, i) < 0 {
					return false
				}
			}
		}
		return true
	}
	k := 0
	for !fits(k) {
		k += p.step
	}

	type site struct{ beat, hand int }
	var caught []site
	for t := range k {
		for hand := range from {
			for range from.at(hand, t) {
				caught = append(caught, site{t, hand})
			}
		}
	}
	q := newPattern(k, p.hands)
	q.step, q.handsPer = p.step, p.handsPer
	for i := range max(len(from[0]), len(to[0])) {
		for hand := range to {
			for range missing(k, hand, i) {
				// the first prop caught, from this hand if both catch then
				c := max(0, slices.Index(caught, site{caught[0].beat, hand}))
				t := caught[c]
				q.add(t.beat, t.hand, patternThrow{height: Height(k + i - t.beat), to: hand})
				caught = slices.Delete(caught, c, c+1)
			}
		}
	}
	return q.sorted()
}

// DirectStart is a way into a pattern without entry throws: each hand
// starts out holding the props it is the first to throw, and the pattern
// begins right away, at a beat where that shares them out well.
type DirectStart struct {
	Hands    []int  `json:"hands" nullable:"false" example:"[2,2]" doc:"Props held in each hand at the start: right then left, as the ladder has them: the right hand throws first, or the first of each sync pair"`
	Notation string `json:"notation" example:"3[33]3" doc:"The pattern from the beat it starts on"`
}

// evenEnough is the most props one hand may start with over the other
// where a more even start exists.
const evenEnough = 2

// DirectStarts returns the direct starts of a pattern, for an excited one the most
// even first: that one, and any other split about as even (evenEnough),
// each at the first beat that has it. A start that throws into a hand still
// holding a prop for later is left out (throwsIntoHeld): 615 from two in
// each hand hands its 1 to a full hand, 561 from three and one does not. A
// ground state pattern has one, from its first beat in the ground state;
// passing patterns and polyrhythms have none worked out.
func DirectStarts(notation string) ([]DirectStart, error) {
	v, p, err := read(notation)
	if err != nil {
		return nil, err
	}
	if v != nil {
		p = v.pattern()
	}
	if p.jugglers() > 1 || p.poly() || p.props() == 0 {
		return nil, nil
	}
	excited := p.excited()
	uneven := func(s DirectStart) int { return max(s.Hands[0], s.Hands[1]) - min(s.Hands[0], s.Hands[1]) }
	var starts []DirectStart
	states, beats := p.states(), p.throwingBeats()
	for i, t := range beats {
		if !slices.ContainsFunc(p.throws[t], func(ths []patternThrow) bool { return len(ths) > 0 }) {
			continue // nobody starts with an empty beat
		}
		if !excited && !p.ground(states[t], t) {
			continue
		}
		s := DirectStart{Hands: make([]int, 2)}
		for hand, counts := range states[t] {
			for beat, n := range counts {
				s.Hands[p.handAt(hand, beat)] += n
			}
		}
		// the same split the other way round is the same start, mirrored
		if slices.ContainsFunc(starts, func(o DirectStart) bool { return uneven(o) == uneven(s) }) {
			continue
		}
		q := p.part(rotated(beats, i))
		if excited && q.throwsIntoHeld(states[t]) {
			continue
		}
		s.Notation = q.String()
		starts = append(starts, s)
		if !excited {
			break
		}
	}
	slices.SortStableFunc(starts, func(a, b DirectStart) int { return cmp.Compare(uneven(a), uneven(b)) })
	n := 1 // the most even, however uneven
	for n < len(starts) && uneven(starts[n]) <= evenEnough {
		n++
	}
	return starts[:min(n, len(starts))], nil
}

// handAt is which of a solo juggler's two hands a prop landing on a beat
// lands in: the pattern's own for sync, while async hands take turns, the
// first throwing on beat 0.
func (p *pattern) handAt(hand, beat int) int {
	if p.hands == 1 {
		return beat % 2
	}
	return hand
}

// throwsIntoHeld reports whether a solo pattern begun with the props of its
// first state in hand throws one into a hand that still holds another to
// throw on a later beat. A 2 to the same hand stays in it, so it arrives
// nowhere.
func (p *pattern) throwsIntoHeld(start patternState) bool {
	var last [2]int // the beat each hand throws its last held prop
	for hand, counts := range start {
		for beat, n := range counts {
			if n > 0 {
				h := p.handAt(hand, beat)
				last[h] = max(last[h], beat)
			}
		}
	}
	for t := range max(last[0], last[1]) {
		for hand, throws := range p.throws[t%p.period] {
			for _, th := range throws {
				held := th.height == 2 && th.to == hand && !th.tossed
				if lands := t + int(th.height); !held && lands < last[p.handAt(th.to, lands)] {
					return true
				}
			}
		}
	}
	return false
}
