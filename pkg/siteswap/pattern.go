package siteswap

import (
	"cmp"
	"fmt"
	"slices"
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
	// handsPer is each juggler's hands: 2 for sync, else 1.
	handsPer int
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
	p := &pattern{period: period, hands: hands, step: 1, handsPer: 1, throws: make([][][]patternThrow, period)}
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
	p.handsPer = scale // checked above: sync jugglers have 2 hands, async 1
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

// String writes the pattern in siteswap notation, as its hands call for:
// sync pairs for two hands a juggler, <|> for several jugglers, [] for a
// multiplex, x for a throw to the other side and p for a pass. A sync
// pattern whose second half mirrors its first is written as the first
// half and an asterisk.
func (p *pattern) String() string {
	if half, ok := p.starredHalf(); ok {
		return half.writeOut() + "*"
	}
	return p.writeOut()
}

// writeOut is String without the asterisk: every beat written out.
func (p *pattern) writeOut() string {
	var sb strings.Builder
	jugglers := p.hands / p.handsPer
	if jugglers > 1 {
		sb.WriteString("<")
	}
	for j := range jugglers {
		if j > 0 {
			sb.WriteString("|")
		}
		for t := 0; t < p.period; t += p.step {
			if p.handsPer == 1 {
				p.writeThrowsAt(&sb, t, j)
				continue
			}
			sb.WriteString("(")
			p.writeThrowsAt(&sb, t, 2*j)
			sb.WriteString(",")
			p.writeThrowsAt(&sb, t, 2*j+1)
			sb.WriteString(")")
		}
	}
	if jugglers > 1 {
		sb.WriteString(">")
	}
	return sb.String()
}

// writeThrowsAt writes what hand throws on beat t: 0 for nothing, a
// multiplex in brackets.
func (p *pattern) writeThrowsAt(sb *strings.Builder, t, hand int) {
	throws := p.throws[t][hand]
	if len(throws) == 0 {
		sb.WriteString("0")
		return
	}
	if len(throws) > 1 {
		sb.WriteString("[")
	}
	for _, th := range throws {
		sb.WriteString(th.height.String())
		if p.handsPer == 2 && th.to%2 != hand%2 {
			sb.WriteString("x")
		}
		if th.to/p.handsPer != hand/p.handsPer {
			sb.WriteString("p")
		}
	}
	if len(throws) > 1 {
		sb.WriteString("]")
	}
}

// composition splits the pattern into prime patterns where it passes
// through a state twice, as VanillaSiteswap.Composition does: walking the
// period, a state seen before closes the stretch since then, which is
// taken out as a part. Only a beat the hands throw on starts a part, so a
// sync part is made of whole pairs. A prime pattern is its own one part.
func (p *pattern) composition() []*pattern {
	states := p.states()
	var parts []*pattern
	var beats []int
	var keys []string
	seen := map[string]bool{}
	for t := 0; t < p.period; t += p.step {
		key := fmt.Sprint([][]int(states[t]))
		if seen[key] {
			j := slices.Index(keys, key)
			for _, k := range keys[j+1:] {
				delete(seen, k)
			}
			parts = append(parts, p.part(beats[j:]))
			beats, keys = beats[:j], keys[:j]
		}
		seen[key] = true
		beats = append(beats, t)
		keys = append(keys, key)
	}
	return append(parts, p.part(beats))
}

// part is the pattern of the given throwing beats of p, in order, each
// with the beats after it up to the next throwing one.
func (p *pattern) part(beats []int) *pattern {
	q := newPattern(len(beats)*p.step, p.hands)
	q.step, q.handsPer = p.step, p.handsPer
	for i, t := range beats {
		for k := range p.step {
			for hand, throws := range p.throws[t+k] {
				q.throws[i*p.step+k][hand] = slices.Clone(throws)
			}
		}
	}
	return q
}

// throwingBeats are the beats the hands throw on, one per notation beat.
func (p *pattern) throwingBeats() []int {
	beats := make([]int, 0, p.period/p.step)
	for t := 0; t < p.period; t += p.step {
		beats = append(beats, t)
	}
	return beats
}

// beatKeys are the throws of each notation beat, to compare beats by.
func (p *pattern) beatKeys() []string {
	beats := p.throwingBeats()
	keys := make([]string, len(beats))
	for i, t := range beats {
		keys[i] = fmt.Sprint(p.throws[t : t+p.step])
	}
	return keys
}

// repeated reports whether the pattern is a shorter one juggled over and
// over, like (4,4)(4,4).
func (p *pattern) repeated() bool {
	keys := p.beatKeys()
	return primitivePeriod(keys) < len(keys)
}

// reduce returns the shortest block of notation beats the pattern repeats,
// or the pattern itself when it doesn't repeat.
func (p *pattern) reduce() *pattern {
	n := primitivePeriod(p.beatKeys())
	if n == p.period/p.step {
		return p
	}
	return p.part(p.throwingBeats()[:n])
}

// mirror returns the pattern with every juggler's hands swapped, a throw
// to the right going to the left: the same pattern juggled the other way
// round, which an asterisk adds as a pattern's second half.
func (p *pattern) mirror() *pattern {
	q := p.part(p.throwingBeats())
	if p.handsPer != 2 {
		return q
	}
	for t, beat := range q.throws {
		mirrored := make([][]patternThrow, q.hands)
		for hand, throws := range beat {
			for i := range throws {
				throws[i].to ^= 1
			}
			mirrored[hand^1] = throws
		}
		q.throws[t] = mirrored
	}
	return q
}

// starredHalf returns the first half of a sync pattern whose second half
// mirrors it, which is the pattern written with an asterisk. A half that
// mirrors itself, like (4,4), is a plain repeat and has no asterisk.
func (p *pattern) starredHalf() (*pattern, bool) {
	beats := p.throwingBeats()
	if p.handsPer != 2 || len(beats)%2 != 0 {
		return nil, false
	}
	first, second := p.part(beats[:len(beats)/2]), p.part(beats[len(beats)/2:])
	mirrored := fmt.Sprint(first.mirror().throws)
	if mirrored != fmt.Sprint(second.throws) || mirrored == fmt.Sprint(first.throws) {
		return nil, false
	}
	return first, true
}

// sorted returns the pattern with each multiplex throw's parts in order,
// highest first, so [34] and [43] are one throw.
func (p *pattern) sorted() *pattern {
	q := p.part(p.throwingBeats())
	for _, beat := range q.throws {
		for _, throws := range beat {
			slices.SortFunc(throws, compareThrow)
		}
	}
	return q
}

// canonical returns the pattern's canonical form: its shortest repeating
// block in canonical rotation, as VanillaSiteswap.Normalize for vanilla.
func (p *pattern) canonical() *pattern {
	return p.sorted().reduce().canonicalRotation()
}

// canonicalRotation returns the rotation, by whole notation beats, that
// starts at the lowest state and prefers higher throws where states tie,
// as VanillaSiteswap.normalizeRotation does for vanilla. A sync pattern
// juggled with its hands swapped is the same pattern, so its mirror's
// rotations compete too. A state ties with its mirror (compareStates), so
// between a pattern and its mirror the throws decide, the left hand's
// first: (6x,4)* rather than (4,6x)*, the way they are usually written.
//
// A rotation's states are the pattern's own, rotated, so rotations compare
// as their sequences of rotationKeys do, which leastRotationIndex orders
// in linear time.
func (p *pattern) canonicalRotation() *pattern {
	variants := []*pattern{p}
	if p.handsPer == 2 {
		variants = append(variants, p.mirror())
	}
	compare := compareRotationKeys(p.handsPer)
	var best *pattern
	var bestKeys []rotationKey
	for _, v := range variants {
		keys := v.rotationKeys()
		k := leastRotationIndex(keys, compare)
		keys = rotated(keys, k)
		if best == nil || slices.CompareFunc(keys, bestKeys, compare) < 0 {
			best, bestKeys = v.part(rotated(v.throwingBeats(), k)), keys
		}
	}
	return best
}

// rotationKey is what canonicalRotation orders a notation beat by: the
// state before it, then its throws, throws[k][hand] k beats into it.
type rotationKey struct {
	state  patternState
	throws [][][]patternThrow
}

// rotationKeys are the pattern's notation beats as canonicalRotation
// compares them.
func (p *pattern) rotationKeys() []rotationKey {
	states := p.states()
	beats := p.throwingBeats()
	keys := make([]rotationKey, len(beats))
	for i, t := range beats {
		keys[i] = rotationKey{state: states[t], throws: p.throws[t : t+p.step]}
	}
	return keys
}

// compareRotationKeys orders two notation beats: the lower state first,
// then the higher throws, hand by hand.
func compareRotationKeys(handsPer int) func(a, b rotationKey) int {
	return func(a, b rotationKey) int {
		if c := compareStates(a.state, b.state, handsPer); c != 0 {
			return c
		}
		for k := range a.throws {
			for hand := range a.throws[k] {
				ta, tb := a.throws[k][hand], b.throws[k][hand]
				// more throws first: a throw before an empty hand, a
				// multiplex before a single throw
				if c := cmp.Compare(len(tb), len(ta)); c != 0 {
					return c
				}
				if c := slices.CompareFunc(ta, tb, compareThrow); c != 0 {
					return c
				}
			}
		}
		return 0
	}
}

// compareStates orders states as the vanilla state's number does: hand by
// hand, each from its furthest beat down. A juggler's hands count as a
// pair in either order, so a state and its mirror tie.
func compareStates(a, b patternState, handsPer int) int {
	ka, kb := pairedHands(a, handsPer), pairedHands(b, handsPer)
	for hand := range ka {
		if c := compareCounts(ka[hand], kb[hand]); c != 0 {
			return c
		}
	}
	return 0
}

// pairedHands orders each juggler's hands of a state the same way whichever
// side is which.
func pairedHands(st patternState, handsPer int) patternState {
	if handsPer == 1 {
		return st
	}
	paired := slices.Clone(st)
	for j := 0; j < len(paired); j += handsPer {
		slices.SortFunc(paired[j:j+handsPer], compareCounts)
	}
	return paired
}

// compareCounts orders one hand's counts from its furthest beat down.
func compareCounts(a, b []int) int {
	for i, v := range slices.Backward(a) {
		if c := cmp.Compare(v, b[i]); c != 0 {
			return c
		}
	}
	return 0
}

// compareThrow puts the higher throw first, then the one to the lower hand.
func compareThrow(a, b patternThrow) int {
	if c := cmp.Compare(b.height, a.height); c != 0 {
		return c
	}
	return cmp.Compare(a.to, b.to)
}
