package siteswap

import (
	"cmp"
	"errors"
	"fmt"
	"math"
	"slices"

	"github.com/gottschali/go-juggle/pkg/graph"
)

// A routine juggles several solo patterns one after the other. What joins
// two of them is looked for on the juggler's two hands and the beats they
// throw on, not on a notation's own state: every prop in the air as one
// pattern is left has to come down where and when the next one needs a prop.
// So an async and a sync pattern join as two async ones do, one hand waiting
// a beat, and a pattern with more props is joined by some that are thrown in.

// RoutineStep is one of a routine's patterns.
type RoutineStep struct {
	Pattern string `json:"pattern" example:"531" doc:"The pattern, any solo siteswap but a polyrhythm"`
	Beats   int    `json:"beats" example:"12" doc:"How many beats it is juggled for at least: it is left at the first good moment after them. The last step goes on for good"`
}

// RoutinePart is where in a routine a step's pattern is juggled. The beats
// from its End to the next part's Start are the throws from one to the other.
type RoutinePart struct {
	Start  int `json:"start" doc:"The first beat of the pattern's own throws"`
	End    int `json:"end" doc:"The beat after them; for the last part, the end of the throws given"`
	Origin int `json:"origin" doc:"The beat the pattern's own first beat falls on, or would have: Start, or before it where it is joined midway"`
	Span   int `json:"span" doc:"Beats until the pattern's hands are back where they started"`
}

// RoutineArrival is a prop that joins a routine after its start.
type RoutineArrival struct {
	Prop int `json:"prop"`
	Beat int `json:"beat" doc:"The beat it is thrown on for the first time"`
	Hand int `json:"hand" doc:"The hand that catches it, and throws it then"`
}

// Routine is the throws of several patterns, one after the other.
type Routine struct {
	Props  int           `json:"props" doc:"How many props it has at its end"`
	Parts  []RoutinePart `json:"parts" nullable:"false" doc:"One for each step"`
	Throws []Flight      `json:"throws" nullable:"false" doc:"Every throw, by beat then hand. Props are numbered in the order they join; the orbit is that of the pattern the throw belongs to, 0 between two"`
	// Loop to the last throw is one full period of the last pattern.
	Loop    int              `json:"loop" doc:"The beat from which the throws are the last pattern's full period, to repeat for good"`
	Arrives []RoutineArrival `json:"arrives" nullable:"false" doc:"The props that are not there from the start"`
}

// maxRoutineBeats bounds a routine, as a ladder is bounded.
const maxRoutineBeats = MaxLadderBeats

// airborne is a prop on its way to a hand, and the throw that sent it.
type airborne struct {
	prop             int
	lands, to        int
	beat, hand, slot int
}

// landings are the props in the air by where they come down.
type landings map[[2]int][]airborne

func (l landings) add(a airborne) {
	at := [2]int{a.lands, a.to}
	l[at] = append(l[at], a)
}

// NewRoutine joins the steps' patterns into one routine, each to the next
// by the easiest throws found (join).
func NewRoutine(steps []RoutineStep) (*Routine, error) {
	if len(steps) == 0 {
		return nil, errors.New("give at least one pattern")
	}
	patterns := make([]*pattern, len(steps))
	for i, step := range steps {
		p, err := routinePattern(step)
		if err != nil {
			return nil, fmt.Errorf("step %d: %w", i+1, err)
		}
		patterns[i] = p
	}

	r := &Routine{Throws: []Flight{}, Arrives: []RoutineArrival{}, Props: patterns[0].props()}
	air := landings{}
	for prop, a := range patterns[0].state(0) {
		th := patterns[0].throwAt(a.from)
		lands := a.at + int(th.height)
		air.add(airborne{
			prop: prop, lands: lands, to: patterns[0].physicalHand(lands, th.to),
			beat: a.at, hand: a.from.hand, slot: a.from.index,
		})
	}
	part := RoutinePart{Span: patterns[0].span()}
	for i, p := range patterns {
		if i == len(patterns)-1 {
			// once every prop thrown before it has landed, the pattern repeats
			r.Loop = part.Origin
			for r.Loop < part.Start+maxLanding(air, part.Start)+1 {
				r.Loop += part.Span
			}
			part.End = r.Loop + p.fullPeriod()
			if part.End > maxRoutineBeats {
				return nil, fmt.Errorf("a routine of %d beats is too long, at most %d", part.End, maxRoutineBeats)
			}
			r.juggle(p, part.Origin, part.Start, part.End, air)
			r.Parts = append(r.Parts, part)
			break
		}
		if steps[i].Beats > maxRoutineBeats-part.Start {
			return nil, fmt.Errorf("a routine is at most %d beats", maxRoutineBeats)
		}
		next := patterns[i+1]
		best, err := r.join(p, next, part, part.Start+steps[i].Beats, air)
		if err != nil {
			return nil, fmt.Errorf("from %s to %s: %w", steps[i].Pattern, steps[i+1].Pattern, err)
		}
		part.End = best.cut
		r.juggle(p, part.Origin, part.Start, part.End, air)
		r.Parts = append(r.Parts, part)
		r.cross(best, air)
		part = RoutinePart{Start: best.enter, Origin: best.enter - best.phase, Span: next.span()}
	}
	slices.SortFunc(r.Throws, func(a, b Flight) int {
		return cmp.Or(cmp.Compare(a.Beat, b.Beat), cmp.Compare(a.Hand, b.Hand), cmp.Compare(a.Index, b.Index))
	})
	return r, nil
}

func routinePattern(step RoutineStep) (*pattern, error) {
	v, p, err := read(step.Pattern)
	if err != nil {
		return nil, err
	}
	if v != nil {
		p = v.pattern()
	}
	switch {
	case p.jugglers() > 1:
		return nil, errors.New("a routine is for one juggler")
	case p.poly():
		return nil, errors.New("a routine cannot have a polyrhythm")
	case p.props() == 0:
		return nil, errors.New("a pattern without props")
	case step.Beats < 0:
		return nil, errors.New("beats cannot be negative")
	}
	return p, nil
}

// maxLanding is how many beats after `from` the last prop in the air lands.
func maxLanding(air landings, from int) int {
	last := 0
	for at := range air {
		last = max(last, at[0]-from)
	}
	return last
}

// juggle makes p's throws on the beats from start up to end, p's own beat 0
// falling on origin, with the props in the air.
func (r *Routine) juggle(p *pattern, origin, start, end int, air landings) {
	orbitOf, _ := p.siteOrbits()
	for beat := start; beat < end; beat++ {
		t := beat - origin
		for hand, throws := range p.throws[t%p.period] {
			for i, prop := range air.caught(beat, p.physicalHand(t, hand)) {
				th := throws[i]
				lands := t + int(th.height)
				r.throw(airborne{
					prop: prop, lands: origin + lands, to: p.physicalHand(lands, th.to),
					beat: beat, hand: p.physicalHand(t, hand), slot: i,
				}, orbitOf[slot{t % p.period, hand, i}], th.tossed, air)
			}
		}
	}
}

// caught takes the props that land in a hand on a beat out of the air, the
// ones thrown earlier first (see the convention at the top of props.go).
func (l landings) caught(beat, hand int) []int {
	at := [2]int{beat, hand}
	in := l[at]
	delete(l, at)
	slices.SortFunc(in, func(a, b airborne) int {
		return cmp.Or(cmp.Compare(a.beat, b.beat), cmp.Compare(a.hand, b.hand), cmp.Compare(a.slot, b.slot))
	})
	props := make([]int, len(in))
	for i, a := range in {
		props[i] = a.prop
	}
	return props
}

func (r *Routine) throw(a airborne, orbit int, tossed bool, air landings) {
	r.Throws = append(r.Throws, Flight{
		Beat: a.beat, Hand: a.hand, Index: a.slot, Height: Height(a.lands - a.beat),
		To: a.to, Prop: a.prop, Orbit: orbit, Tossed: tossed,
	})
	air.add(a)
}

// joint is a way from one pattern into the next.
type joint struct {
	// cut is the beat the pattern stops at, enter the one the next begins on,
	// at its own beat phase.
	cut, enter, phase int
	// moves are the throws in between: of the prop that lands at from, to.
	moves []move
	// arrivals are where the props the next pattern has more of come in.
	arrivals [][2]int
	cost     int
}

type move struct{ from, to [2]int }

// impossible is the cost of a throw nobody can make.
const impossible = 1 << 20

// moveCost is how far a throw between two patterns is from an easy one: as
// high as the next pattern's throws are on average, which is its number of
// props. A throw back to its own hand needs that hand to have thrown before
// it comes down.
func moveCost(m move, props int) int {
	height := m.to[0] - m.from[0]
	if height < 1 || height == 1 && m.to[1] == m.from[1] {
		return impossible
	}
	return (height - props) * (height - props)
}

// rhythmCost is how far the beats a hand throws on are from every other one:
// throwing on two beats in a row is a hurry, best avoided, and waiting for
// one more is not much.
func rhythmCost(beats []int) int {
	slices.Sort(beats)
	beats = slices.Compact(beats)
	cost := 0
	for i := 1; i < len(beats); i++ {
		switch gap := beats[i] - beats[i-1]; {
		case gap == 1:
			cost += 60
		case gap > 2:
			cost += 2 * (gap - 2)
		}
	}
	return cost
}

// join finds the easiest way from p, juggled as part says, into next, p
// stopping at beat `after` or within a round of its hands after it.
//
// For a beat to stop at, a beat to enter next at and the state next is
// entered in, the props still in the air then must land where that state has
// one, and each of the props caught before is thrown to one of the landings
// left: the cheapest assignment is the join. Stopping and entering later
// costs as well, so a join is no longer than it is worth.
func (r *Routine) join(p, next *pattern, part RoutinePart, after int, air landings) (*joint, error) {
	if next.props() < p.props() {
		return nil, errors.New("the next pattern has fewer props")
	}
	var best *joint
	// the pattern played on to each beat it can be cut at, on a copy
	probe := &Routine{}
	air = air.clone()
	at := part.Start
	first := after + (p.step-(after-part.Origin)%p.step)%p.step
	for cut := first; cut < first+p.span(); cut += p.step {
		probe.juggle(p, part.Origin, at, cut, air)
		at = cut
		lastThrows := [2]int{math.MinInt, math.MinInt}
		for _, th := range probe.Throws {
			lastThrows[th.Hand] = max(lastThrows[th.Hand], th.Beat)
		}
		for wait := 0; wait <= maxLanding(air, cut)+1+next.step; wait++ {
			for phase := 0; phase < next.span(); phase += next.step {
				j := jointAt(next, cut, cut+wait, phase, lastThrows, air)
				if j == nil {
					continue
				}
				j.cost += cut - first + wait
				if best == nil || j.cost < best.cost {
					best = j
				}
			}
		}
	}
	if best == nil {
		return nil, errors.New("no way found")
	}
	return best, nil
}

func (l landings) clone() landings {
	out := make(landings, len(l))
	for at, in := range l {
		out[at] = slices.Clone(in)
	}
	return out
}

// jointAt is the cheapest joint for one beat to stop at, one to enter next
// at and one phase of it; nil where the props in the air don't allow it.
func jointAt(next *pattern, cut, enter, phase int, lastThrows [2]int, air landings) *joint {
	needed := map[[2]int]int{}
	for _, a := range next.state(phase) {
		th := next.throwAt(a.from)
		lands := a.at + int(th.height)
		needed[[2]int{enter + lands - phase, next.physicalHand(lands, th.to)}]++
	}
	beats := [2][]int{}
	for hand, beat := range lastThrows {
		if beat != math.MinInt {
			beats[hand] = append(beats[hand], beat)
		}
	}
	for at := range needed {
		beats[at[1]] = append(beats[at[1]], at[0])
	}
	var from, to [][2]int
	for at, in := range air {
		beats[at[1]] = append(beats[at[1]], at[0])
		if at[0] < enter {
			for range in {
				from = append(from, at)
			}
			continue
		}
		if needed[at] < len(in) {
			return nil
		}
		needed[at] -= len(in)
	}
	for at, n := range needed {
		for range n {
			to = append(to, at)
		}
	}
	// the same join for the same patterns, whatever order the maps are in
	bySite := func(a, b [2]int) int { return cmp.Or(cmp.Compare(a[0], b[0]), cmp.Compare(a[1], b[1])) }
	slices.SortFunc(from, bySite)
	slices.SortFunc(to, bySite)
	props := next.props()
	cost := make([][]int, len(from))
	for i := range cost {
		cost[i] = make([]int, len(to))
		for k := range to {
			cost[i][k] = moveCost(move{from[i], to[k]}, props)
		}
	}
	columns, total := graph.MinCostAssignment(cost)
	if total >= impossible {
		return nil
	}
	j := &joint{cut: cut, enter: enter, phase: phase, cost: total + rhythmCost(beats[0]) + rhythmCost(beats[1])}
	// New props can arrive anywhere, so only assign the ones already in play.
	used := make([]bool, len(to))
	for i, k := range columns {
		j.moves = append(j.moves, move{from[i], to[k]})
		used[k] = true
	}
	for k := range to {
		if !used[k] {
			j.arrivals = append(j.arrivals, to[k])
		}
	}
	return j
}

// cross makes a joint's throws, and has its new props come in.
func (r *Routine) cross(j *joint, air landings) {
	for i := 0; i < len(j.moves); {
		from := j.moves[i].from
		for slot, prop := range air.caught(from[0], from[1]) {
			to := j.moves[i].to
			r.throw(airborne{prop: prop, lands: to[0], to: to[1], beat: from[0], hand: from[1], slot: slot}, 0, false, air)
			i++
		}
	}
	slices.SortFunc(j.arrivals, func(a, b [2]int) int { return cmp.Or(cmp.Compare(a[0], b[0]), cmp.Compare(a[1], b[1])) })
	for _, at := range j.arrivals {
		r.Arrives = append(r.Arrives, RoutineArrival{Prop: r.Props, Beat: at[0], Hand: at[1]})
		// it comes in under the props thrown by hand: last of a multiplex
		air.add(airborne{prop: r.Props, lands: at[0], to: at[1], beat: at[0]})
		r.Props++
	}
}
