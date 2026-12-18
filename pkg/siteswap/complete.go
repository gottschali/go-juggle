package siteswap

import (
	"cmp"
	"slices"
	"strings"
)

// Completing a typed prefix follows Josh Mermelstein's Juggle Suggest 2: on
// every site (a beat of one juggler's hand) as many throws must land as
// leave. The prefix fixes some sites' throws and some catches; the rest of
// the period is filled by pairing the throws still to make with the catches
// still missing. Here a site is a beat, a juggler and a hand, so the same
// search completes async, sync, multiplex and passing patterns.

// CompleteOptions constrains the patterns Complete returns. A zero field
// leaves its part free.
type CompleteOptions struct {
	// Props is the exact number of props.
	Props int
	// MaxHeight caps the throws Complete adds, as written (a sync 4 is 4).
	// Zero means the higher of 9 (10 for sync) and the prefix's highest.
	MaxHeight Height
	// MinPeriod and MaxPeriod bound the period, inclusive: beats for async,
	// sync beats for sync, each juggler's beats for passing.
	MinPeriod, MaxPeriod int
	// PeriodMultipleOf keeps periods that are a multiple of it.
	PeriodMultipleOf int
	// PeriodCoprimeWith keeps periods with no common factor with it.
	PeriodCoprimeWith int
	// Multiplex is the most throws one hand makes at once; zero or one adds
	// no multiplex, and a prefix that has one then has no completions.
	Multiplex int
	// Jugglers is how many jugglers a passing pattern has; zero means as
	// many as typed, at least two.
	Jugglers int
	// Limit caps the number of patterns; zero means DefaultCompleteLimit.
	Limit int
}

// DefaultCompleteLimit is how many completions Complete returns by default.
const DefaultCompleteLimit = 16

const (
	// completePeriods is how many allowed periods past the prefix are tried.
	completePeriods = 4
	// completeReach is how far past the prefix a period may go.
	completeReach = 24
	// completeBudget bounds the search, in throws placed, for one prefix.
	completeBudget = 50000
)

// AllowsPeriod reports whether a pattern of period n meets the options.
func (o CompleteOptions) AllowsPeriod(n int) bool {
	return n >= max(o.MinPeriod, 1) &&
		(o.MaxPeriod == 0 || n <= o.MaxPeriod) &&
		(o.PeriodMultipleOf <= 0 || n%o.PeriodMultipleOf == 0) &&
		(o.PeriodCoprimeWith <= 0 || gcd(n, o.PeriodCoprimeWith) == 1)
}

// Complete returns valid siteswaps that begin with prefix, as typed, and go
// on past it: async, sync and passing (<..|..>), with multiplexes where the
// options allow. Throws are single characters (0-9, a-o). Polyrhythms,
// Prechac notation, mixed async and sync, and * have no completions.
// Shorter periods come first, then patterns with fewer added multiplexes,
// fewer zeros and lower throws. A pattern that repeats a shorter one is
// left out.
func Complete(prefix string, opts CompleteOptions) []string {
	typed, ok := parsePrefix(prefix)
	if !ok || typed.empty() {
		return nil
	}
	capacity := max(opts.Multiplex, 1)
	if typed.highestCount > capacity {
		return nil
	}
	maxHeight := int(opts.MaxHeight)
	if maxHeight == 0 {
		maxHeight = 9
		if typed.sync {
			maxHeight = 10
		}
		maxHeight = max(maxHeight, typed.highest)
	}
	maxHeight = min(maxHeight, MaxThrowHeight)
	if typed.highest > maxHeight {
		return nil
	}
	jugglers := 1
	if typed.passing {
		jugglers = max(opts.Jugglers, len(typed.jugglers), 2)
		if opts.Jugglers > 0 && len(typed.jugglers) > opts.Jugglers {
			return nil
		}
	}
	limit := opts.Limit
	if limit <= 0 {
		limit = DefaultCompleteLimit
	}

	first, last := typed.periods()
	var res []string
	budget := completeBudget
	tried := 0
	for n := first; n <= last && tried < completePeriods && len(res) < limit && budget > 0; n++ {
		if opts.MaxPeriod > 0 && n > opts.MaxPeriod {
			break
		}
		if !opts.AllowsPeriod(n) {
			continue
		}
		tried++
		s := search{
			typed: typed, n: n, jugglers: jugglers, capacity: capacity,
			maxHeight: maxHeight, props: opts.Props, budget: &budget,
		}
		for _, c := range s.run() {
			if len(res) == limit {
				break
			}
			if !c.p.repeated() {
				res = append(res, prefix+typed.rest(c.p))
			}
		}
	}
	return res
}

// ── The typed prefix ─────────────────────────────────────────────────────────

// typedThrow is a throw as typed.
type typedThrow struct {
	height int // as written
	cross  bool
	pass   bool
}

// typedSlot is one hand's throws at one beat, as far as typed.
type typedSlot struct {
	throws  []typedThrow
	bracket bool // a [ was typed
	closed  bool // the slot takes no more throws
	commas  bool // its multiplex separates throws with commas
	comma   bool // it ends in a comma
}

type typedBeat struct {
	slots  []typedSlot // one per hand
	hand   int         // the hand being typed (sync: 1 once the comma is in)
	closed bool
}

type typedJuggler struct {
	beats []typedBeat
}

// typedPrefix is what a prefix fixes, and where in the notation it stops.
type typedPrefix struct {
	sync, passing bool
	jugglers      []typedJuggler
	// closed is set once the passing group's > is typed.
	closed       bool
	highest      int // the highest height written
	highestCount int // the most throws typed in one slot
}

func (t *typedPrefix) hands() int {
	if t.sync {
		return 2
	}
	return 1
}

func (t *typedPrefix) empty() bool {
	return len(t.jugglers) == 0 || (len(t.jugglers) == 1 && len(t.jugglers[0].beats) == 0 && !t.passing)
}

// periods is the range of periods worth trying: the prefix's own beats
// (one more, if it ends between beats), up to a period every throw fits in.
func (t *typedPrefix) periods() (int, int) {
	if t.closed {
		return 0, -1
	}
	cur := len(t.jugglers) - 1
	if t.passing && cur > 0 {
		// The first juggler's throws are all in: that is the period.
		n := len(t.jugglers[0].beats)
		if len(t.jugglers[cur].beats) > n {
			return 0, -1
		}
		return n, n
	}
	beats := t.jugglers[cur].beats
	k := len(beats)
	first := k + 1
	if k > 0 && !beats[k-1].closed {
		first = k
	}
	if t.passing {
		// More jugglers still to come may follow this one's last beat.
		first = max(k, 1)
	}
	return first, k + completeReach
}

// parsePrefix reads as much notation as a prefix holds. It fails on
// notation Complete does not extend.
func parsePrefix(prefix string) (*typedPrefix, bool) {
	t := &typedPrefix{}
	// The grammar takes spaces beside punctuation only: 5 3 is no siteswap.
	if words := strings.Fields(prefix); len(words) > 1 {
		for i := 1; i < len(words); i++ {
			if !strings.ContainsAny(words[i-1][len(words[i-1])-1:]+words[i][:1], "()[]<>|,") {
				return nil, false
			}
		}
	}
	text := strings.ReplaceAll(prefix, " ", "")
	if text == "" {
		return t, true
	}
	i := 0
	if text[0] == '<' {
		t.passing = true
		i = 1
	}
	t.jugglers = []typedJuggler{{}}
	kindKnown := false
	juggler := func() *typedJuggler { return &t.jugglers[len(t.jugglers)-1] }
	beat := func() *typedBeat {
		bs := juggler().beats
		if len(bs) == 0 || bs[len(bs)-1].closed {
			return nil
		}
		return &juggler().beats[len(bs)-1]
	}
	setKind := func(sync bool) bool {
		if !kindKnown {
			t.sync, kindKnown = sync, true
		}
		return t.sync == sync
	}
	for i < len(text) {
		c := text[i]
		b := beat()
		switch {
		case t.closed:
			return nil, false
		case c == '(':
			if b != nil || !setKind(true) {
				return nil, false
			}
			juggler().beats = append(juggler().beats, typedBeat{slots: make([]typedSlot, 2)})
		case c == ',' && b != nil && t.sync && b.hand == 0 && !b.slots[0].open():
			if len(b.slots[0].throws) == 0 {
				return nil, false
			}
			b.slots[0].closed = true
			b.hand = 1
		case c == ',' && b != nil && b.slots[b.hand].open():
			s := &b.slots[b.hand]
			if len(s.throws) == 0 {
				return nil, false
			}
			s.commas, s.comma = true, true
		case c == ')':
			if b == nil || !t.sync || b.hand != 1 || b.slots[1].open() || len(b.slots[1].throws) == 0 {
				return nil, false
			}
			b.slots[1].closed = true
			b.closed = true
		case c == '[':
			if b == nil {
				if !setKind(false) {
					return nil, false
				}
				juggler().beats = append(juggler().beats, typedBeat{slots: make([]typedSlot, 1)})
				b = beat()
			}
			s := &b.slots[b.hand]
			if len(s.throws) > 0 || s.bracket {
				return nil, false
			}
			s.bracket = true
		case c == ']':
			if b == nil || !b.slots[b.hand].open() || len(b.slots[b.hand].throws) < 2 {
				return nil, false
			}
			b.slots[b.hand].closed = true
			if !t.sync {
				b.closed = true
			}
		case c == '|' || c == '>':
			if !t.passing || b != nil || len(juggler().beats) == 0 {
				return nil, false
			}
			if c == '>' {
				t.closed = true
			} else {
				t.jugglers = append(t.jugglers, typedJuggler{})
			}
		case c == 'x' || c == 'p':
			th := lastThrow(b, juggler())
			if th == nil || (c == 'x' && (th.cross || !t.sync)) || (c == 'p' && (th.pass || !t.passing)) {
				return nil, false
			}
			if c == 'x' {
				th.cross = true
			} else {
				th.pass = true
			}
		default:
			h, ok := singleCharHeight(rune(c))
			if !ok {
				return nil, false
			}
			if b == nil {
				if !setKind(false) {
					return nil, false
				}
				juggler().beats = append(juggler().beats, typedBeat{slots: make([]typedSlot, 1)})
				b = beat()
			}
			s := &b.slots[b.hand]
			if s.closed || (!s.bracket && len(s.throws) > 0) || (s.bracket && h == 0) {
				return nil, false
			}
			s.comma = false
			s.throws = append(s.throws, typedThrow{height: h})
			t.highest = max(t.highest, h)
			t.highestCount = max(t.highestCount, len(s.throws))
			if !s.bracket {
				s.closed = true
				if !t.sync {
					b.closed = true
				}
			}
		}
		i++
	}
	if t.sync {
		for _, j := range t.jugglers {
			for _, b := range j.beats {
				for _, s := range b.slots {
					for _, th := range s.throws {
						if th.height%2 == 1 {
							return nil, false
						}
					}
				}
			}
		}
	}
	return t, true
}

// lastThrow is the throw just typed, which a modifier then follows.
func lastThrow(b *typedBeat, j *typedJuggler) *typedThrow {
	if b == nil {
		// Only an async throw ends its beat as it is typed.
		if len(j.beats) == 0 || len(j.beats[len(j.beats)-1].slots) != 1 || j.beats[len(j.beats)-1].slots[0].bracket {
			return nil
		}
		b = &j.beats[len(j.beats)-1]
	}
	for h, v := range slices.Backward(b.slots) {
		if th := v.throws; len(th) > 0 && h <= b.hand {
			return &th[len(th)-1]
		}
	}
	return nil
}

func (s typedSlot) open() bool { return s.bracket && !s.closed }

// ── The search ───────────────────────────────────────────────────────────────

// slotAt is one hand at one throwing beat of the pattern.
type slotAt struct{ beat, hand int }

// completion is a pattern the search found, with what ranks it.
type completion struct {
	p *pattern
	// added counts the hands given a multiplex the prefix did not ask for.
	added, zeros, highest int
	// heights are the added throws, in notation order.
	heights []int
}

type search struct {
	typed                                   *typedPrefix
	n, jugglers, capacity, maxHeight, props int
	budget                                  *int

	step, handsPer, period int
	order                  []slotAt // every hand at every throwing beat, in notation order
	// fixed is what the prefix throws, a 0 as a throw that lands where it
	// is made, so that every hand throws as many as it catches.
	fixed   map[slotAt][]patternThrow
	asked   map[slotAt]bool // an open [ was typed there
	need    map[slotAt]int  // throws still to make
	catches map[slotAt]int  // catches still missing
	from    []slotAt        // one entry per throw still to make
	made    []patternThrow
	found   []completion
}

func (s *search) run() []completion {
	t := s.typed
	s.handsPer = t.hands()
	s.step = s.handsPer
	s.period = s.n * s.step
	s.fixed = map[slotAt][]patternThrow{}
	s.asked = map[slotAt]bool{}
	s.need = map[slotAt]int{}
	s.catches = map[slotAt]int{}
	for j := range s.jugglers {
		for b := range s.n {
			for h := range s.handsPer {
				s.order = append(s.order, slotAt{b * s.step, j*s.handsPer + h})
			}
		}
	}

	downs := map[slotAt]int{}
	closed := map[slotAt]bool{}
	sum := 0
	for j, jug := range t.jugglers {
		if len(jug.beats) > s.n {
			return nil
		}
		for bi, b := range jug.beats {
			for h, slot := range b.slots {
				at := slotAt{bi * s.step, j*s.handsPer + h}
				closed[at] = slot.closed
				s.asked[at] = slot.bracket
				for _, th := range slot.throws {
					if th.height == 0 && (th.cross || th.pass) {
						return nil
					}
					to := j
					if th.pass {
						to = (j + 1) % s.jugglers
					}
					hand := h
					if th.cross {
						hand = 1 - h
					}
					pt := patternThrow{height: Height(th.height), to: to*s.handsPer + hand}
					s.fixed[at] = append(s.fixed[at], pt)
					downs[s.landing(at, pt)]++
					sum += th.height
				}
			}
		}
	}

	// How many throws every hand makes: as typed where its slot is done,
	// otherwise as many as land there, at least one (two in an open [).
	for _, at := range s.order {
		ups := len(s.fixed[at])
		count := ups
		if closed[at] {
			if downs[at] > ups {
				return nil
			}
		} else {
			count = max(ups, downs[at], 1)
			if s.asked[at] {
				count = max(count, ups+1, 2)
			}
			if count > s.capacity {
				return nil
			}
			s.need[at] = count - ups
			for range s.need[at] {
				s.from = append(s.from, at)
			}
		}
		s.catches[at] = count - downs[at]
	}
	s.place(0, sum)
	slices.SortStableFunc(s.found, func(a, b completion) int {
		return cmp.Or(
			cmp.Compare(a.added, b.added),
			cmp.Compare(a.zeros, b.zeros),
			cmp.Compare(a.highest, b.highest),
			slices.Compare(a.heights, b.heights),
		)
	})
	return s.found
}

func (s *search) landing(from slotAt, th patternThrow) slotAt {
	return slotAt{(from.beat + int(th.height)) % s.period, th.to}
}

// place makes the i-th throw still to make, then the rest.
func (s *search) place(i, sum int) {
	if *s.budget <= 0 {
		return
	}
	target := s.props * s.period
	if s.props > 0 && (sum > target || sum+(len(s.from)-i)*s.maxHeight < target) {
		return
	}
	if i == len(s.from) {
		if s.props == 0 || sum == target {
			if c, ok := s.complete(); ok {
				s.found = append(s.found, c)
			}
		}
		return
	}
	from := s.from[i]
	multiplex := len(s.fixed[from])+s.need[from] > 1
	// A hand's added throws go in one order, so each multiplex is made once.
	var floor *patternThrow
	if i > 0 && s.from[i-1] == from {
		floor = &s.made[len(s.made)-1]
	}
	for _, to := range s.order {
		if s.catches[to] == 0 {
			continue
		}
		for _, th := range s.throwsBetween(from, to) {
			if multiplex && th.height == 0 {
				continue
			}
			if floor != nil && cmp.Or(cmp.Compare(floor.to, th.to), cmp.Compare(floor.height, th.height)) > 0 {
				continue
			}
			*s.budget--
			s.catches[to]--
			s.made = append(s.made, th)
			s.place(i+1, sum+int(th.height))
			s.made = s.made[:len(s.made)-1]
			s.catches[to]++
		}
	}
}

// throwsBetween is every throw within the height cap from one hand to
// another, lowest first: to the juggler's own hands, or the next juggler's.
func (s *search) throwsBetween(from, to slotAt) []patternThrow {
	fromJ, toJ := from.hand/s.handsPer, to.hand/s.handsPer
	if toJ != fromJ && toJ != (fromJ+1)%s.jugglers {
		return nil
	}
	var res []patternThrow
	for h := ((to.beat-from.beat)%s.period + s.period) % s.period; h <= s.maxHeight; h += s.period {
		if h == 0 && to != from {
			continue
		}
		res = append(res, patternThrow{height: Height(h), to: to.hand})
	}
	return res
}

// complete is the pattern the search has filled in.
func (s *search) complete() (completion, bool) {
	p := newPattern(s.period, s.jugglers*s.handsPer)
	p.step, p.handsPer = s.step, s.handsPer
	c := completion{p: p}
	for _, at := range s.order {
		for _, th := range s.fixed[at] {
			p.add(at.beat, at.hand, th)
		}
	}
	for i, th := range s.made {
		from := s.from[i]
		p.add(from.beat, from.hand, th)
		if th.height == 0 {
			c.zeros++
		}
		c.highest = max(c.highest, int(th.height))
		c.heights = append(c.heights, int(th.height))
	}
	for at, n := range s.need {
		if n > 0 && len(p.throws[at.beat][at.hand]) > 1 && !s.asked[at] {
			c.added++
		}
	}
	return c, p.validate() == nil
}

// ── Writing the rest ─────────────────────────────────────────────────────────

// rest writes the notation the prefix leaves out, continuing where it stops.
func (t *typedPrefix) rest(p *pattern) string {
	var sb strings.Builder
	slot := func(beat, hand int, typed *typedSlot) {
		switch {
		case typed == nil || (len(typed.throws) == 0 && !typed.bracket):
			p.writeThrowsAt(&sb, beat, hand)
		case !typed.closed:
			for i, th := range p.throws[beat][hand][len(typed.throws):] {
				if typed.commas && (i > 0 || !typed.comma) {
					sb.WriteString(",")
				}
				p.writeThrow(&sb, hand, th)
			}
			sb.WriteString("]")
		}
	}
	cur := len(t.jugglers) - 1
	for j := cur; j < p.jugglers(); j++ {
		var beats []typedBeat
		if j == cur {
			beats = t.jugglers[cur].beats
		} else {
			sb.WriteString("|")
		}
		for bi, beat := range p.throwingBeats() {
			switch {
			case bi >= len(beats):
				p.writeBeat(&sb, beat, j)
			case beats[bi].closed:
			case !t.sync:
				slot(beat, j, &beats[bi].slots[0])
			default:
				if beats[bi].hand == 0 {
					slot(beat, 2*j, &beats[bi].slots[0])
					sb.WriteString(",")
				}
				slot(beat, 2*j+1, &beats[bi].slots[1])
				sb.WriteString(")")
			}
		}
	}
	if t.passing {
		sb.WriteString(">")
	}
	return sb.String()
}

func singleCharHeight(r rune) (int, bool) {
	switch {
	case r >= '0' && r <= '9':
		return int(r - '0'), true
	case r >= 'a' && r <= 'a'+MaxThrowHeight-10:
		return int(r-'a') + 10, true
	}
	return 0, false
}
