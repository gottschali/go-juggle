package siteswap

import (
	"fmt"
	"slices"
	"strconv"
	"strings"
)

// A polyrhythm, ({4,4,4},{6,6}), writes a cycle of an A:B rhythm as one
// bracket: in it the faster hand throws A times, every second beat as in
// sync, and the slower hand B times, evenly spread over the same 2A beats,
// so its values are fractions in general (ADR 0006).
//
// It compiles to a pattern on a grid fine enough for both hands: with a:b
// the rhythm reduced, a written beat is unit grid beats, b or b/2, so that
// every throw falls on a whole grid beat. The pattern's sites say which
// grid beats each hand throws on.

// Polyrhythm is a polyrhythmic pattern's rhythm, reduced and faster first.
type Polyrhythm struct {
	Fast int `json:"fast" example:"3" doc:"Throws of the faster hand per cycle"`
	Slow int `json:"slow" example:"2" doc:"Throws of the slower hand per cycle"`
}

func (r Polyrhythm) String() string {
	return fmt.Sprintf("%d:%d", r.Fast, r.Slow)
}

// polyUnit is how many grid beats a written beat takes in the reduced
// rhythm a:b: the slow hand throws every 2a/b written beats, a whole number
// of grid beats once a written beat is b of them, or b/2 for an even b.
func polyUnit(b int) int {
	if b%2 == 0 {
		return b / 2
	}
	return b
}

// polyHandName names a hand of a polyrhythm by its place in the brackets.
func polyHandName(hand int) string {
	return [...]string{"first", "second"}[hand]
}

// polyPattern compiles the parsed polyrhythm to a pattern.
func (p *parser) polyPattern() (*pattern, error) {
	if p.flags.Passing {
		return nil, fmt.Errorf("polyrhythms are for one juggler")
	}
	throws := p.throws
	cycles := p.numBeats
	if p.flags.asterisk {
		// the mirrored half: each cycle again with the hands swapped
		for _, t := range p.throws {
			t.beat += cycles
			t.source.hand ^= 1
			throws = append(throws, t)
		}
		cycles *= 2
	}
	counts := make([][2]int, cycles)
	for _, t := range throws {
		counts[t.beat][t.source.hand]++
	}
	fast, slow := max(counts[0][0], counts[0][1]), min(counts[0][0], counts[0][1])
	for c, n := range counts {
		if max(n[0], n[1]) != fast || min(n[0], n[1]) != slow {
			return nil, fmt.Errorf("cycle %d is %d:%d, but cycle 1 is %d:%d: every cycle has the same rhythm",
				c+1, max(n[0], n[1]), min(n[0], n[1]), fast, slow)
		}
	}
	if fast == slow {
		return nil, fmt.Errorf("both hands throw %d times a cycle: write it as a sync pattern", fast)
	}
	// 6:4 is two cycles of 3:2, the hands coinciding twice
	g := gcd(fast, slow)
	a, b := fast/g, slow/g
	unit := polyUnit(b)
	cycle := 2 * a * unit // grid beats of a reduced cycle
	period := cycles * g * cycle

	pat := newPolyPattern(period, cycle, unit)
	pat.notation = strings.Join(strings.Fields(p.Buffer), "")
	// siteOf is the grid beat a hand's index-th throw of a written cycle is on
	siteOf := func(c, hand, index int) int {
		every := g * cycle / counts[c][hand]
		return c*g*cycle + index*every
	}
	for _, t := range throws {
		pat.sites[siteOf(t.beat, t.source.hand, t.index)][t.source.hand] = true
	}
	for _, t := range throws {
		from := t.source.hand
		to := from
		if t.crossed {
			to ^= 1
		}
		at := siteOf(t.beat, from, t.index)
		where := fmt.Sprintf("cycle %d, the %s hand's throw %d", t.beat+1, polyHandName(from), t.index+1)
		height, err := pat.polyHeight(t.written, at, to)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", where, err)
		}
		if height == 0 && t.crossed {
			return nil, fmt.Errorf("%s: an empty hand, 0, does not cross", where)
		}
		pat.add(at, from, patternThrow{height: height, to: to, tossed: t.tossed})
	}
	return pat, nil
}

// value is a polyrhythm's value, num/den in written beats, in lowest terms.
type value struct{ num, den int }

func newValue(num, den int) value {
	g := gcd(num, den)
	return value{num / g, den / g}
}

// valueOf is the value of a grid height.
func (p *pattern) valueOf(h Height) value {
	return newValue(int(h), p.unit)
}

// polyHeight reads a written value as the grid height of a throw made on
// grid beat at that lands in hand to. It must land where that hand throws;
// a decimal is the one such value it is the rounding of.
func (p *pattern) polyHeight(written string, at, to int) (Height, error) {
	if whole, frac, ok := strings.Cut(written, "."); ok {
		return p.polyDecimal(written, whole, frac, at, to)
	}
	v, err := parseValue(written)
	if err != nil {
		return 0, err
	}
	if v.num == 0 {
		return 0, nil
	}
	if h := v.num * p.unit / v.den; v.num*p.unit%v.den != 0 || !p.sites[(at+h)%p.period][to] {
		return 0, fmt.Errorf("%s does not land on a beat of the %s hand; the nearest that do are %s",
			formatValue(v), polyHandName(to), p.nearestLandings(v, at, to))
	}
	return Height(v.num * p.unit / v.den), nil
}

// polyDecimal resolves a decimal, 5.3, to the value landing in hand to
// whose rounding to as many digits it is. There is at most one: a hand
// throws at least 2 beats apart, so its landings are too far apart to
// round alike.
func (p *pattern) polyDecimal(written, whole, frac string, at, to int) (Height, error) {
	w, err1 := strconv.Atoi(whole)
	f, err2 := strconv.Atoi(frac)
	if err1 != nil || err2 != nil || len(frac) > 6 || w > MaxNotationHeight {
		return 0, fmt.Errorf("invalid value: %s", written)
	}
	scale := 1
	for range frac {
		scale *= 10
	}
	d := w*scale + f // the decimal is d/scale
	// grid height h is h/unit written beats, which rounds to d/scale when
	// it is at most half a last digit away
	near := d * p.unit / scale
	for _, h := range p.landings(at, to, near-p.unit, near+p.unit+1) {
		if 2*abs(h*scale-d*p.unit) <= p.unit {
			return Height(h), nil
		}
	}
	return 0, fmt.Errorf("%s is no throw to the %s hand in %s, where the nearest are %s",
		written, polyHandName(to), p.rhythm(), p.nearestLandings(newValue(d, scale), at, to))
}

// landings are the grid heights from lo to hi of the throws from grid beat
// at that land where hand to throws.
func (p *pattern) landings(at, to, lo, hi int) []int {
	var out []int
	for h := max(1, lo); h <= hi; h++ {
		if p.sites[(at+h)%p.period][to] {
			out = append(out, h)
		}
	}
	return out
}

// nearestLandings writes the values just below and above v that land
// where hand to throws.
func (p *pattern) nearestLandings(v value, at, to int) string {
	var out []string
	below, above := -1, -1
	for _, h := range p.landings(at, to, 1, v.num*p.unit/v.den+p.period+1) {
		switch {
		case h*v.den < v.num*p.unit:
			below = h
		case h*v.den > v.num*p.unit && above < 0:
			above = h
		}
	}
	for _, h := range []int{below, above} {
		if h > 0 {
			out = append(out, formatValue(p.valueOf(Height(h))))
		}
	}
	return strings.Join(out, " and ")
}

// rhythm is the polyrhythm's rhythm, faster first.
func (p *pattern) rhythm() Polyrhythm {
	n := p.cycleCounts(0)
	g := gcd(n[0], n[1])
	return Polyrhythm{Fast: max(n[0], n[1]) / g, Slow: min(n[0], n[1]) / g}
}

// cycleCounts is how many sites each hand has in the cycle from grid beat t.
func (p *pattern) cycleCounts(t int) (n [2]int) {
	for i := t; i < t+p.step; i++ {
		for hand := range 2 {
			if p.sites[i][hand] {
				n[hand]++
			}
		}
	}
	return n
}

// parseValue reads an exact value: a whole number or a letter, a fraction
// 16/3, or the written form 5¹⁄₃.
func parseValue(s string) (value, error) {
	invalid := fmt.Errorf("invalid value: %s", s)
	if n, d, ok := strings.Cut(s, "/"); ok {
		num, err1 := strconv.Atoi(n)
		den, err2 := strconv.Atoi(d)
		if err1 != nil || err2 != nil || den == 0 || num > MaxNotationHeight*den {
			return value{}, invalid
		}
		return newValue(num, den), nil
	}
	if strings.ContainsRune(s, '⁄') {
		whole, frac, _ := strings.Cut(s, "⁄")
		i := strings.IndexFunc(whole, func(r rune) bool { return digitOf(r, superscripts) >= 0 })
		num, den := scriptDigits(whole[i:], superscripts), scriptDigits(frac, subscripts)
		if den == 0 || den > 1000 || num > 1000 {
			return value{}, invalid
		}
		w := 0
		if i > 0 {
			h, err := parseLongHeight(whole[:i])
			if err != nil {
				return value{}, err
			}
			w = int(h)
		}
		return newValue(w*den+num, den), nil
	}
	h, err := parseLongHeight(s)
	if err != nil {
		return value{}, err
	}
	return value{int(h), 1}, nil
}

const (
	superscripts = "⁰¹²³⁴⁵⁶⁷⁸⁹"
	subscripts   = "₀₁₂₃₄₅₆₇₈₉"
)

// digitOf is the digit r writes in the script, or -1.
func digitOf(r rune, script string) int {
	return slices.Index([]rune(script), r)
}

// scriptDigits reads a number written in superscript or subscript digits.
func scriptDigits(s, script string) int {
	n := 0
	for _, r := range s {
		n = 10*n + digitOf(r, script)
	}
	return n
}

// writeScript writes n in superscript or subscript digits.
func writeScript(n int, script string) string {
	digits := []rune(script)
	var sb strings.Builder
	for _, c := range strconv.Itoa(n) {
		sb.WriteRune(digits[c-'0'])
	}
	return sb.String()
}

// formatValue writes a value as its whole part in digits and what is left
// as a fraction in superscript and subscript digits around the fraction
// slash: 4, 10, 5¹⁄₃, ²⁄₃ (ADR 0006).
func formatValue(v value) string {
	whole, rest := v.num/v.den, v.num%v.den
	out := ""
	if whole > 0 || rest == 0 {
		out = strconv.Itoa(whole)
	}
	if rest > 0 {
		out += writeScript(rest, superscripts) + "⁄" + writeScript(v.den, subscripts)
	}
	return out
}

// site reports whether hand throws on grid beat t: for a polyrhythm as its
// sites say, else on every notation beat.
func (p *pattern) site(t, hand int) bool {
	if p.sites == nil {
		return t%p.step == 0
	}
	return p.sites[t][hand]
}

// newPolyPattern is an empty polyrhythm of period grid beats, in cycles
// of cycle grid beats, a written beat taking unit of them: no hand throws
// anywhere until its sites are set.
func newPolyPattern(period, cycle, unit int) *pattern {
	p := newPattern(period, 2)
	p.step, p.handsPer, p.unit = cycle, 2, unit
	p.sites = make([][]bool, period)
	for t := range p.sites {
		p.sites[t] = make([]bool, 2)
	}
	return p
}

// poly reports whether the pattern is a polyrhythm.
func (p *pattern) poly() bool {
	return p.sites != nil
}

// writePolyCycle writes the polyrhythm's cycle from grid beat t:
// ({4,4,4},{6,6}).
func (p *pattern) writePolyCycle(sb *strings.Builder, t int) {
	sb.WriteString("(")
	for hand := range 2 {
		if hand > 0 {
			sb.WriteString(",")
		}
		sb.WriteString("{")
		first, lone := true, ""
		for i := t; i < t+p.step; i++ {
			if !p.sites[i][hand] {
				continue
			}
			if !first {
				sb.WriteString(",")
			}
			first = false
			throws := p.throws[i][hand]
			if len(throws) == 0 {
				sb.WriteString("0")
				continue
			}
			th := throws[0]
			written := formatValue(p.valueOf(th.height))
			sb.WriteString(written)
			if th.to != hand {
				sb.WriteString("x")
			}
			lone = written
		}
		// a lone throw would read back as several: {12} is 1 and 2, {12,} one
		if n := p.cycleCounts(t)[hand]; n == 1 && len([]rune(lone)) > 1 {
			sb.WriteString(",")
		}
		sb.WriteString("}")
	}
	sb.WriteString(")")
}

// leastFastFirstRotation is the least rotation of the keys, as
// leastRotationIndex finds, among those starting with a cycle in which the
// first hand is the faster: the canonical form writes the faster hand
// first (ADR 0006). It is -1 when the first hand is never the faster.
func (p *pattern) leastFastFirstRotation(keys []rotationKey, compare func(a, b rotationKey) int) int {
	best := -1
	for k, t := range p.throwingBeats() {
		if n := p.cycleCounts(t); n[0] < n[1] {
			continue
		}
		if best < 0 || slices.CompareFunc(rotated(keys, k), rotated(keys, best), compare) < 0 {
			best = k
		}
	}
	return best
}

// translatePoly puts what dump worked out on the grid back in written
// beats: the rhythm, the highest value (rounded up, as heights are whole),
// and the span and full period. The heights are left out, as a value can be
// a fraction.
func (p *pattern) translatePoly(s *Siteswap) {
	r := p.rhythm()
	s.Polyrhythm = &r
	s.SyncNotation = p.syncNotation()
	s.MaxHeight = Height((p.maxHeight() + p.unit - 1) / p.unit)
	s.Heights = nil
	s.Span /= p.unit
	s.FullPeriod /= p.unit
}

// describeSite names a polyrhythm's grid beat t of a hand as written: the
// cycle, and which of that hand's throws in it.
func (p *pattern) describeSite(t, hand int) string {
	start := t - t%p.step
	index := 0
	for i := start; i < t; i++ {
		if p.sites[i][hand] {
			index++
		}
	}
	return fmt.Sprintf("cycle %d, the %s hand's throw %d", start/p.step+1, polyHandName(hand), index+1)
}

// syncNotation writes the polyrhythm in sync notation: the same pattern on
// a grid of pairs, every throw scaled so that both hands throw on whole
// pairs, (8,c)(0,0)(8,0)(0,c)(8,0)(0,0) for ({4,4,4},{6,6}).
func (p *pattern) syncNotation() string {
	scale := 1
	for t, hands := range p.sites {
		if t%2 == 1 && (hands[0] || hands[1]) {
			scale = 2
		}
	}
	q := newPattern(p.period*scale, 2)
	q.step, q.handsPer = 2, 2
	for t, beat := range p.throws {
		for hand, throws := range beat {
			for _, th := range throws {
				q.add(t*scale, hand, patternThrow{height: th.height * Height(scale), to: th.to, tossed: th.tossed})
			}
		}
	}
	return q.writeOut()
}

// polyrhythmNotation writes a solo sync pattern that is a polyrhythm in
// brace notation: (8,c)(0,0)(8,0)(0,c)(8,0)(0,0) is ({4,4,4},{6,6}). It is
// one when each hand throws (anything but a 0) every so many pairs, the two
// hands at different rates, and both on some pair, where the brace form
// starts. A value is the sync height over the faster hand's pairs between
// throws, as that hand throws every second beat in braces.
func (p *pattern) polyrhythmNotation() (string, bool) {
	if !p.soloSync() || p.multiplex() > 1 {
		return "", false
	}
	pairs := p.period / p.step
	var every [2]int
	var first [2]int
	for hand := range 2 {
		var at []int
		for i := range pairs {
			if len(p.throws[i*p.step][hand]) > 0 {
				at = append(at, i)
			}
		}
		if len(at) == 0 || pairs%len(at) != 0 {
			return "", false
		}
		every[hand], first[hand] = pairs/len(at), at[0]
		for k, i := range at {
			if i != at[0]+k*every[hand] {
				return "", false
			}
		}
	}
	if every[0] == every[1] {
		return "", false
	}
	// the first pair both hands throw on
	start := -1
	for i := range pairs {
		if (i-first[0])%every[0] == 0 && (i-first[1])%every[1] == 0 && i >= first[0] && i >= first[1] {
			start = i
			break
		}
	}
	if start < 0 {
		return "", false
	}
	fast := min(every[0], every[1])
	cycle := every[0] * every[1] / gcd(every[0], every[1]) // pairs
	var sb strings.Builder
	for c := range pairs / cycle {
		sb.WriteString("(")
		for hand := range 2 {
			if hand > 0 {
				sb.WriteString(",")
			}
			sb.WriteString("{")
			var values []string
			for i := 0; i < cycle; i += every[hand] {
				th := p.throws[((start+c*cycle+i)%pairs)*p.step][hand][0]
				v := formatValue(newValue(int(th.height), fast))
				if th.to != hand {
					v += "x"
				}
				values = append(values, v)
			}
			sb.WriteString(strings.Join(values, ","))
			if len(values) == 1 && len([]rune(values[0])) > 1 {
				sb.WriteString(",")
			}
			sb.WriteString("}")
		}
		sb.WriteString(")")
	}
	// read back, to be sure it is the same pattern and keep its canonical form
	s, err := New(sb.String())
	if err != nil || !s.Flags.Polyrhythm || s.Props != p.props() {
		return "", false
	}
	return s.Normalized, true
}
