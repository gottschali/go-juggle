package siteswap

import (
	"fmt"
	"math/big"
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

	pat := newPattern(period, 2)
	pat.step, pat.handsPer, pat.unit = cycle, 2, unit
	pat.notation = strings.Join(strings.Fields(p.Buffer), "")
	pat.sites = make([][]bool, period)
	for t := range pat.sites {
		pat.sites[t] = make([]bool, 2)
	}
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
		pat.add(at, from, patternThrow{height: height, to: to})
	}
	return pat, nil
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
	if v.Sign() == 0 {
		return 0, nil
	}
	grid := new(big.Rat).Mul(v, big.NewRat(int64(p.unit), 1))
	if !grid.IsInt() || !p.sites[(at+int(grid.Num().Int64()))%p.period][to] {
		return 0, fmt.Errorf("%s does not land on a beat of the %s hand; the nearest that do are %s",
			p.formatValue(v), polyHandName(to), p.nearestLandings(v, at, to))
	}
	return Height(grid.Num().Int64()), nil
}

// polyDecimal resolves a decimal, 5.3, to the value landing in hand to
// whose rounding to as many digits it is. There is at most one: a hand
// throws at least 2 beats apart, so its landings are too far apart to
// round alike.
func (p *pattern) polyDecimal(written, whole, frac string, at, to int) (Height, error) {
	w, err1 := strconv.Atoi(whole)
	f, err2 := strconv.Atoi(frac)
	if err1 != nil || err2 != nil || len(frac) > 6 {
		return 0, fmt.Errorf("invalid value: %s", written)
	}
	scale := int64(1)
	for range frac {
		scale *= 10
	}
	d := big.NewRat(int64(w)*scale+int64(f), scale)
	// a value rounds to d when it is at most half a last digit away
	half := big.NewRat(1, 2*scale)
	for _, c := range p.landings(at, to, d, big.NewRat(1, 1)) {
		if diff := new(big.Rat).Sub(c, d); diff.Abs(diff).Cmp(half) <= 0 {
			return Height(new(big.Rat).Mul(c, big.NewRat(int64(p.unit), 1)).Num().Int64()), nil
		}
	}
	return 0, fmt.Errorf("%s is no throw to the %s hand in %s, where the nearest are %s",
		written, polyHandName(to), p.rhythm(), p.nearestLandings(d, at, to))
}

// landings are the values, in written beats, of the throws from grid beat
// at that land where hand to throws, within width of v.
func (p *pattern) landings(at, to int, v, width *big.Rat) []*big.Rat {
	unit := big.NewRat(int64(p.unit), 1)
	lo := new(big.Rat).Mul(new(big.Rat).Sub(v, width), unit)
	hi := new(big.Rat).Mul(new(big.Rat).Add(v, width), unit)
	loF, _ := lo.Float64()
	hiF, _ := hi.Float64()
	var out []*big.Rat
	for h := max(1, int(loF)-1); h <= int(hiF)+1; h++ {
		if p.sites[(at+h)%p.period][to] {
			out = append(out, big.NewRat(int64(h), int64(p.unit)))
		}
	}
	return out
}

// nearestLandings writes the values just below and above v that land
// where hand to throws.
func (p *pattern) nearestLandings(v *big.Rat, at, to int) string {
	var below, above *big.Rat
	for _, c := range p.landings(at, to, v, big.NewRat(int64(p.period), int64(p.unit))) {
		switch c.Cmp(v) {
		case -1:
			below = c
		case 1:
			if above == nil {
				above = c
			}
		}
	}
	var out []string
	for _, c := range []*big.Rat{below, above} {
		if c != nil {
			out = append(out, p.formatValue(c))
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
func parseValue(s string) (*big.Rat, error) {
	if num, den, ok := strings.Cut(s, "/"); ok {
		v, ok := new(big.Rat).SetString(num + "/" + den)
		if !ok || den == "0" {
			return nil, fmt.Errorf("invalid value: %s", s)
		}
		return v, nil
	}
	if strings.ContainsRune(s, '⁄') {
		whole, frac, _ := strings.Cut(s, "⁄")
		i := strings.IndexFunc(whole, func(r rune) bool { return digitOf(r, superscripts) >= 0 })
		num, den := scriptDigits(whole[i:], superscripts), scriptDigits(frac, subscripts)
		if den == 0 {
			return nil, fmt.Errorf("invalid value: %s", s)
		}
		v := big.NewRat(int64(num), int64(den))
		if i > 0 {
			w, err := parseLongHeight(whole[:i])
			if err != nil {
				return nil, err
			}
			v.Add(v, big.NewRat(int64(w), 1))
		}
		return v, nil
	}
	h, err := parseLongHeight(s)
	if err != nil {
		return nil, err
	}
	return big.NewRat(int64(h), 1), nil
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
func writeScript(n int64, script string) string {
	digits := []rune(script)
	var sb strings.Builder
	for _, c := range strconv.FormatInt(n, 10) {
		sb.WriteRune(digits[c-'0'])
	}
	return sb.String()
}

// formatValue writes a value as its whole part in digits and what is left
// as a fraction in superscript and subscript digits around the fraction
// slash: 4, 10, 5¹⁄₃, ²⁄₃ (ADR 0006).
func (p *pattern) formatValue(v *big.Rat) string {
	num, den := v.Num().Int64(), v.Denom().Int64()
	whole, rest := num/den, num%den
	out := ""
	if whole > 0 || rest == 0 {
		out = strconv.FormatInt(whole, 10)
	}
	if rest > 0 {
		out += writeScript(rest, superscripts) + "⁄" + writeScript(den, subscripts)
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
			value := p.formatValue(big.NewRat(int64(th.height), int64(p.unit)))
			sb.WriteString(value)
			if th.to != hand {
				sb.WriteString("x")
			}
			lone = value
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
