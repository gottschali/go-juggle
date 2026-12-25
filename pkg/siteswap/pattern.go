package siteswap

import (
	"cmp"
	"fmt"
	"slices"
	"strings"

	"github.com/gottschali/go-juggle/pkg/prelude"
)

// pattern is any siteswap as throws in time: the one model every notation
// compiles to, so an analysis written against it holds for all of them.
// It is the model of every notation but plain vanilla (multiplex, sync,
// passing), and writes itself back out in that notation (String).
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
	// sites[t][hand] says whether hand throws on beat t, for a polyrhythm,
	// whose hands throw at rates of their own (polyrhythm.go); nil for
	// every other pattern, whose hands throw every step beats. unit is how
	// many beats a polyrhythm's written beat takes.
	sites [][]bool
	unit  int
	// notation is how the pattern was written, when it was read from
	// notation: (4,2x)(2x,4) stays so, where String would write (4,2x)*.
	// A pattern made otherwise, or derived from one, has none.
	notation string
}

// patternThrow is one prop thrown: it lands in hand to, height beats later.
// tossed is a throw written with a T: thrown and caught again where its
// height alone would have it held, a 2T rather than a 2.
type patternThrow struct {
	height Height
	to     int
	tossed bool
}

func newPattern(period, hands int) *pattern {
	p := &pattern{period: period, hands: hands, step: 1, handsPer: 1, throws: make([][][]patternThrow, period)}
	for t := range p.throws {
		p.throws[t] = make([][]patternThrow, hands)
	}
	return p
}

// anyTossed reports whether any throw is written with a T.
func (p *pattern) anyTossed() bool {
	for _, beat := range p.throws {
		for _, throws := range beat {
			if slices.ContainsFunc(throws, func(th patternThrow) bool { return th.tossed }) {
				return true
			}
		}
	}
	return false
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
				if p.poly() {
					where = "at " + p.describeSite(t, hand)
				} else if p.hands > 1 {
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
func (p *pattern) ground(st patternState, t int) bool {
	free := false // an earlier catch was left free
	for i := range st[0] {
		total, hands := 0, 0
		for hand, counts := range st {
			total += counts[i]
			if p.site((t+i)%p.period, hand) {
				hands++
			}
		}
		if hands == 0 {
			if total > 0 {
				return false
			}
			continue
		}
		if total > 0 && free {
			return false
		}
		if total < hands*p.multiplex() {
			free = true
		}
	}
	return true
}

// excited reports whether the pattern never passes through a ground state
// on a beat its hands throw on.
func (p *pattern) excited() bool {
	for t, st := range p.states() {
		if t%p.step == 0 && p.ground(st, t) {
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
	jugglers := p.jugglers()
	if jugglers > 1 {
		sb.WriteString("<")
	}
	for j := range jugglers {
		if j > 0 {
			sb.WriteString("|")
		}
		// An async juggler's throws sit side by side, so separate them
		// when one takes several characters (ADR 0007).
		sep := p.handsPer == 1 && p.maxHeight() > MaxThrowHeight
		beats := p.throwingBeats()
		for i, t := range beats {
			if sep && i > 0 {
				sb.WriteString(",")
			}
			if p.poly() {
				p.writePolyCycle(&sb, t)
				continue
			}
			p.writeBeat(&sb, t, j)
		}
		// A lone throw would read back as several: 25 is 2 and 5, 25, one.
		if sep && len(beats) == 1 && len(p.throws[beats[0]][j]) == 1 {
			sb.WriteString(",")
		}
	}
	if jugglers > 1 {
		sb.WriteString(">")
	}
	return sb.String()
}

// writeBeat writes what juggler j throws on beat t: a pair for sync.
func (p *pattern) writeBeat(sb *strings.Builder, t, j int) {
	if p.handsPer == 1 {
		p.writeThrowsAt(sb, t, j)
		return
	}
	sb.WriteString("(")
	p.writeThrowsAt(sb, t, 2*j)
	sb.WriteString(",")
	p.writeThrowsAt(sb, t, 2*j+1)
	sb.WriteString(")")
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
	long := slices.ContainsFunc(throws, func(th patternThrow) bool { return th.height.long() })
	for i, th := range throws {
		if long && i > 0 {
			sb.WriteString(",")
		}
		p.writeThrow(sb, hand, th)
	}
	if len(throws) > 1 {
		sb.WriteString("]")
	}
}

// writeThrow writes one throw from hand: its height, x when it goes to the
// other side, p when to another juggler, followed by the catcher's letter
// when that is not the next juggler (pC).
func (p *pattern) writeThrow(sb *strings.Builder, hand int, th patternThrow) {
	sb.WriteString(th.height.String())
	if p.handsPer == 2 && th.to%2 != hand%2 {
		sb.WriteString("x")
	}
	if p.passed(hand, th) {
		sb.WriteString("p")
		if p.named(hand, th) {
			sb.WriteString(jugglerLetter(th.to / p.handsPer))
		}
	}
	if th.tossed {
		sb.WriteString("T")
	}
}

// passed reports whether a throw from hand goes to another juggler.
func (p *pattern) passed(hand int, th patternThrow) bool {
	return th.to/p.handsPer != hand/p.handsPer
}

// named reports whether a throw from hand is a pass to some juggler but the
// next, which the notation has to name.
func (p *pattern) named(hand int, th patternThrow) bool {
	from, to := hand/p.handsPer, th.to/p.handsPer
	return to != from && to != (from+1)%p.jugglers()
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
	q.step, q.handsPer, q.unit = p.step, p.handsPer, p.unit
	if p.poly() {
		q.sites = make([][]bool, q.period)
	}
	for i, t := range beats {
		for k := range p.step {
			for hand, throws := range p.throws[t+k] {
				q.throws[i*p.step+k][hand] = slices.Clone(throws)
			}
			if p.poly() {
				q.sites[i*p.step+k] = slices.Clone(p.sites[t+k])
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
		if p.poly() {
			keys[i] += fmt.Sprint(p.sites[t : t+p.step])
		}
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
		if q.poly() {
			q.sites[t][0], q.sites[t][1] = q.sites[t][1], q.sites[t][0]
		}
	}
	return q
}

// renamed returns the pattern with its jugglers renamed: juggler j juggles
// what juggler perm[j] did, and passes follow the names. It is the same
// pattern, its jugglers named in another order.
func (p *pattern) renamed(perm []int) *pattern {
	q := p.part(p.throwingBeats())
	name := make([]int, len(perm)) // name[old] = new
	for j, old := range perm {
		name[old] = j
	}
	hand := func(h int) int { return name[h/q.handsPer]*q.handsPer + h%q.handsPer }
	for t, beat := range q.throws {
		moved := make([][]patternThrow, q.hands)
		for h, throws := range beat {
			for i := range throws {
				throws[i].to = hand(throws[i].to)
			}
			moved[hand(h)] = throws
		}
		q.throws[t] = moved
	}
	return q
}

// maxRenamedJugglers bounds the jugglers canonicalRotation tries every
// naming of; beyond it, only those that keep their order round the circle.
const maxRenamedJugglers = 6

// namings returns the orders the jugglers can be named in, as perm for
// renamed: every one for up to maxRenamedJugglers, else those round the
// circle (circleNamings).
func (p *pattern) namings() [][]int {
	n := p.jugglers()
	if n > maxRenamedJugglers {
		return circleNamings(n)
	}
	var perms [][]int
	for perm := range permuteN(n, true) {
		perms = append(perms, perm)
	}
	return perms
}

// circleNamings returns the orders that keep n jugglers round the circle:
// each juggler first, the others following.
func circleNamings(n int) [][]int {
	perms := make([][]int, n)
	for k := range perms {
		perms[k] = make([]int, n)
		for j := range n {
			perms[k][j] = (j + k) % n
		}
	}
	return perms
}

// namedPasses counts the passes that name their catcher, which a writing
// of the pattern keeps as few as it can.
func (p *pattern) namedPasses() int {
	n := 0
	for _, beat := range p.throws {
		for hand, throws := range beat {
			for _, th := range throws {
				if p.named(hand, th) {
					n++
				}
			}
		}
	}
	return n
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
	key := func(q *pattern) string { return fmt.Sprint(q.throws, q.sites) }
	mirrored := key(first.mirror())
	if mirrored != key(second) || mirrored == key(first) {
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
// Likewise a passing pattern with its jugglers named in another order is
// the same pattern, so those compete too (ADR 0013): first the ones that
// name the fewest catchers, so a pass goes to the next juggler where it
// can, and when one names none, only that one named round the circle;
// then, a state tying with its jugglers named round the circle from
// another one, the higher throws, and then passes before selves, decide:
// <4p3|34p> rather than <34p|4p3>, and <3p3|3p3> rather than <33p|33p>.
//
// A rotation's states are the pattern's own, rotated, so rotations compare
// as their sequences of rotationKeys do, which leastRotationIndex orders
// in linear time.
func (p *pattern) canonicalRotation() *pattern {
	variants := []*pattern{p}
	if p.handsPer == 2 {
		variants = append(variants, p.mirror())
	}
	if n := p.jugglers(); n > 1 {
		var named []*pattern
		for _, v := range variants {
			for _, perm := range p.namings() {
				named = append(named, v.renamed(perm))
			}
		}
		counts := prelude.Map(named, (*pattern).namedPasses)
		fewest := slices.Min(counts)
		variants = nil
		if fewest == 0 {
			// Written with every pass to the next juggler: named round the
			// circle only, as before catchers could be named, so such a
			// pattern keeps the form it had.
			plain := named[slices.Index(counts, 0)]
			bases := []*pattern{plain}
			if p.handsPer == 2 {
				bases = append(bases, plain.mirror())
			}
			for _, v := range bases {
				for _, perm := range circleNamings(n) {
					variants = append(variants, v.renamed(perm))
				}
			}
		} else {
			for i, v := range named {
				if counts[i] == fewest {
					variants = append(variants, v)
				}
			}
		}
	}
	compare := compareRotationKeys(p.handsPer)
	var best *pattern
	var bestKeys []rotationKey
	for _, v := range variants {
		keys := v.rotationKeys()
		k := leastRotationIndex(keys, compare)
		if p.poly() {
			if k = v.leastFastFirstRotation(keys, compare); k < 0 {
				continue
			}
		}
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
				if c := slices.CompareFunc(ta, tb, compareThrowFrom(hand, handsPer)); c != 0 {
					return c
				}
			}
		}
		return 0
	}
}

// compareStates orders states as the vanilla state's number does: hand by
// hand, each from its furthest beat down. A juggler's hands count as a
// pair in either order, so a state and its mirror tie, and the jugglers
// count from whichever comes out least, so a state ties with itself
// renumbered.
func compareStates(a, b patternState, handsPer int) int {
	ka := leastJugglerFirst(pairedHands(a, handsPer), handsPer)
	kb := leastJugglerFirst(pairedHands(b, handsPer), handsPer)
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

// leastJugglerFirst renumbers the jugglers of a state, their order kept, so
// that it compares least.
func leastJugglerFirst(st patternState, handsPer int) patternState {
	best := st
	for k := handsPer; k < len(st); k += handsPer {
		rot := append(slices.Clone(st[k:]), st[:k]...)
		if slices.CompareFunc(rot, best, compareCounts) < 0 {
			best = rot
		}
	}
	return best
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

// compareThrowFrom orders throws from one hand: the higher first, then a
// pass before a self, then the one to the lower hand.
func compareThrowFrom(hand, handsPer int) func(a, b patternThrow) int {
	passed := func(t patternThrow) bool { return t.to/handsPer != hand/handsPer }
	return func(a, b patternThrow) int {
		if c := cmp.Compare(b.height, a.height); c != 0 {
			return c
		}
		if pa, pb := passed(a), passed(b); pa != pb {
			if pa {
				return -1
			}
			return 1
		}
		return cmp.Compare(a.to, b.to)
	}
}

// compareThrow puts the higher throw first, then the one to the lower hand.
func compareThrow(a, b patternThrow) int {
	if c := cmp.Compare(b.height, a.height); c != 0 {
		return c
	}
	return cmp.Compare(a.to, b.to)
}

// newMultiplex is the one-handed pattern throwing heights[i] on beat i: a
// multiplex where there are several, written highest first, and an empty
// hand for none or a 0.
func newMultiplex(heights ...[]Height) *pattern {
	p := newPattern(len(heights), 1)
	for beat, hs := range heights {
		hs = slices.Clone(hs) // the caller may reuse its slices
		slices.SortFunc(hs, descending)
		for _, h := range hs {
			p.add(beat, 0, patternThrow{height: h})
		}
	}
	return p
}

// respelled is the pattern as it was written, spelled as String spells it:
// ({444},{66}) as ({4,4,4},{6,6}), [6,6][4,4] as [66][44]. A sync pattern
// written out stays so: (4,2x)(2x,4), not (4,2x)*.
func (p *pattern) respelled() string {
	if p.notation != "" && !strings.HasSuffix(p.notation, "*") {
		return p.writeOut()
	}
	return p.String()
}

// dump is the pattern and everything known about it, as Siteswap.
func (p *pattern) dump() *Siteswap {
	notation := p.notation
	if notation == "" {
		notation = p.String()
	}
	composition := []string{notation}
	if !p.prime() {
		composition = nil
		for _, part := range p.composition() {
			composition = append(composition, part.String())
		}
	}
	normalized := p.canonical().String()
	entry, exit := p.entryExit()
	s := &Siteswap{
		Flags:         p.flags(),
		Notation:      notation,
		Name:          p.name(),
		Rows:          p.rows(),
		Valid:         true,
		Props:         p.props(),
		Jugglers:      p.jugglers(),
		Period:        p.notationPeriod(),
		MaxHeight:     Height(p.maxHeight()),
		Heights:       p.heights(),
		IsPrime:       p.prime(),
		IsRepeated:    p.repeated(),
		IsExcited:     p.excited(),
		IsSingleOrbit: p.singleOrbit(),
		States:        p.multiplexStates(),
		Normalized:    normalized,
		IsNormalized:  p.respelled() == normalized,
		Entry:         entry,
		Exit:          exit,
		Composition:   composition,
		SiteOrbits:    p.orbitNotations(),
		Span:          p.span(),
		FullPeriod:    p.fullPeriod(),
		Difficulty:    420.0, // TODO
		Multiplex:     p.multiplex(),
		Dual:          p.dualNotation(),
		Beats:         p.beats(),

		CatchesPerPeriod: p.catchesPerPeriod(),
		CatchesPerMinute: p.catchesPerMinute(),
	}
	if p.poly() {
		p.translatePoly(s)
	} else if poly, ok := p.polyrhythmNotation(); ok {
		s.PolyrhythmNotation = poly
	}
	return s
}

// flags are the kind of notation the pattern is written in (String).
func (p *pattern) flags() Flags {
	return Flags{
		Multiplex:  p.multiplex() > 1,
		Sync:       p.handsPer == 2 && !p.poly(),
		Polyrhythm: p.poly(),
		Passing:    p.jugglers() > 1,
	}
}

// jugglers is how many jugglers share the pattern.
func (p *pattern) jugglers() int {
	return p.hands / p.handsPer
}

// notationPeriod is the period in notation beats, a sync pair one, with an
// asterisk's mirrored half spelled out: 1 for (4,4), 2 for (6x,4)*.
func (p *pattern) notationPeriod() int {
	return p.period / p.step
}

// props is how many props all jugglers juggle together. Every prop is in
// the air for as many beats as its throws add up to, so they are the
// heights thrown in a period over its beats.
func (p *pattern) props() int {
	total := 0
	for _, beat := range p.throws {
		for _, throws := range beat {
			for _, th := range throws {
				total += int(th.height)
			}
		}
	}
	return total / p.period
}

// heights returns the distinct throw heights, ascending: a multiplex
// throw's heights each count, a crossing sync throw (4x) is its height, and
// a hand the notation leaves empty is a 0.
func (p *pattern) heights() []Height {
	var hs []Height
	for t, beat := range p.throws {
		for hand, throws := range beat {
			if len(throws) == 0 && p.site(t, hand) {
				hs = append(hs, 0)
			}
			for _, th := range throws {
				hs = append(hs, th.height)
			}
		}
	}
	return distinctHeights(hs)
}

// multiplexStates returns the states the pattern passes through when it
// has one hand: how many props land on each coming beat. A solo sync
// pattern has its sync states instead, one per pair of throws. With more
// hands a state has a row per hand (states), which State has no room for,
// so there are none.
func (p *pattern) multiplexStates() (sts []State) {
	if p.soloSync() {
		return p.syncStatesAsStates()
	}
	if p.hands != 1 {
		return nil
	}
	for _, st := range p.states() {
		sts = append(sts, multiplexState(st[0]).TrimRight())
	}
	return sts
}
