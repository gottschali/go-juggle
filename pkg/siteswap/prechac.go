package siteswap

// Prechac notation writes a symmetric passing pattern, one every juggler
// juggles the same way at a different time, as the throws of one juggler:
// the 3-count is 4.5p 3 3. Of n jugglers each is p/n beats behind the one
// before, p being the period, so a throw's height, counted in the thrower's
// own beats, is a multiple of 1/n, and a pass with index i goes to the
// juggler i·p/n beats behind its thrower. A throw of height h lands on a
// beat its catcher throws on only if h - i·p/n is a whole number. The idea is
// Christophe Prechac's; the notation follows PrechacThis, by Jochen Pfeiffer
// and flowma (http://prechacthis.org), and its MIT licensed rewrite
// prechac_this (https://github.com/jjochen/prechac_this).
//
// Counted in beats of the whole pattern, n to one of a juggler's, a Prechac
// pattern has its jugglers on the beats i·p, modulo n. With p and n coprime
// they take every beat in turn, and the pattern is a vanilla siteswap of n
// times the heights: 4.5p 3 3 is 966. With n dividing p they all throw
// together, and it is a passing siteswap: 3p 3 is <3p3|33p>. In between,
// with jugglers a fraction of a beat apart, it is neither.

import (
	"errors"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
)

// ErrPrechacBetweenBeats is returned for a Prechac pattern whose jugglers
// throw a fraction of a beat apart, which no siteswap notation writes yet.
var ErrPrechacBetweenBeats = errors.New("its jugglers throw a fraction of a beat apart, which siteswap notation cannot write yet")

// PrechacThrow is one throw of a Prechac pattern.
type PrechacThrow struct {
	// Height is in beats of the whole pattern, the jugglers' number times the
	// height in the thrower's own beats: 9 for the 4.5p of two jugglers.
	Height Height
	// Pass is 0 for a self, and i for a pass to the juggler i places on.
	Pass int
}

// Prechac is a symmetric passing pattern in Prechac notation: what each of
// its jugglers throws, in order.
type Prechac struct {
	Jugglers int
	Throws   []PrechacThrow
}

// Period is how many throws a juggler makes before repeating.
func (p *Prechac) Period() int {
	return len(p.Throws)
}

// Prechac writes s, juggled by the given number of jugglers throwing in
// turn, in Prechac notation: 966 for two is 4.5p 3 3. The period and the
// number of jugglers must be coprime, or the jugglers would not all throw
// the same sequence.
func (s *VanillaSiteswap) Prechac(jugglers int) (*Prechac, error) {
	if jugglers < 2 {
		return nil, fmt.Errorf("a Prechac pattern needs at least 2 jugglers, not %d", jugglers)
	}
	n := s.Period()
	if gcd(n, jugglers) != 1 {
		return nil, fmt.Errorf("%v has period %d: %d jugglers throwing in turn would not throw the same sequence", s, n, jugglers)
	}
	// A throw from beat t lands on beat t+h, juggler i on where i·n = h,
	// modulo the jugglers' number.
	inverse := modInverse(n%jugglers, jugglers)
	res := &Prechac{Jugglers: jugglers, Throws: make([]PrechacThrow, n)}
	for k := range res.Throws {
		h := s.heights[k*jugglers%n]
		res.Throws[k] = PrechacThrow{Height: h, Pass: int(h) * inverse % jugglers}
	}
	return res, nil
}

// fourHandedPrechac is s juggled four handed, by two jugglers, in Prechac
// notation, or "" for an even period, which two cannot juggle that way.
func (s *VanillaSiteswap) fourHandedPrechac() string {
	p, err := s.Prechac(2)
	if err != nil {
		return ""
	}
	return p.String()
}

// modInverse returns the x with a·x = 1 modulo m, for a and m coprime.
func modInverse(a, m int) int {
	for x := range m {
		if a*x%m == 1%m {
			return x
		}
	}
	panic(fmt.Sprintf("%d has no inverse modulo %d", a, m))
}

// prechacThisThrow matches one throw of PrechacThis's own notation,
// p(height, index, origin), whose origin is the height the throw would have
// without its Prechac shift, which reading it can do without.
var prechacThisThrow = regexp.MustCompile(`^p\(\s*([0-9./]+)\s*,\s*([0-9]+)\s*,\s*[0-9./]+\s*\)$`)

// prechacToken matches one throw as Prechac notation writes it: a height,
// and p for a pass with its index after it, in digits or as a subscript.
var prechacToken = regexp.MustCompile(`^([0-9./]+)(?:([pP])([0-9₀-₉]*))?$`)

// ParsePrechac reads a Prechac pattern of the given number of jugglers,
// written as its throws, like 4.5p 3 3 (spaces or commas between them, 3p2
// or 3p₂ for a pass two jugglers on, 10/3 for a height between beats), or
// as PrechacThis writes it, [p(4.5,1,7),p(3,0,3),p(3,0,3)]. It checks every
// throw lands where its catcher throws, not that the pattern is valid.
func ParsePrechac(s string, jugglers int) (*Prechac, error) {
	if jugglers < 2 {
		return nil, fmt.Errorf("a Prechac pattern needs at least 2 jugglers, not %d", jugglers)
	}
	res := &Prechac{Jugglers: jugglers}
	trimmed := strings.TrimSpace(s)
	if strings.HasPrefix(trimmed, "[") && strings.HasSuffix(trimmed, "]") {
		inner := trimmed[1 : len(trimmed)-1]
		// split between the throws, not at the commas inside them
		for part := range strings.SplitSeq(strings.ReplaceAll(inner, "),", ")\x00"), "\x00") {
			m := prechacThisThrow.FindStringSubmatch(strings.TrimSpace(part))
			if m == nil {
				return nil, fmt.Errorf("Prechac pattern %q: %q is not a throw p(height,index,origin)", s, part)
			}
			t, err := prechacThrow(m[1], m[2], jugglers)
			if err != nil {
				return nil, fmt.Errorf("Prechac pattern %q: %w", s, err)
			}
			res.Throws = append(res.Throws, t)
		}
	} else {
		for _, tok := range strings.FieldsFunc(trimmed, func(r rune) bool { return r == ' ' || r == ',' || r == '\t' }) {
			m := prechacToken.FindStringSubmatch(tok)
			if m == nil {
				return nil, fmt.Errorf("Prechac pattern %q: %q is not a throw, like 3, 4.5p or 3p2", s, tok)
			}
			index := "0"
			if m[2] != "" {
				index = subscriptDigits(m[3])
				if index == "" {
					index = "1"
				}
			}
			t, err := prechacThrow(m[1], index, jugglers)
			if err != nil {
				return nil, fmt.Errorf("Prechac pattern %q: %w", s, err)
			}
			res.Throws = append(res.Throws, t)
		}
	}
	if len(res.Throws) == 0 {
		return nil, fmt.Errorf("Prechac pattern %q has no throws", s)
	}
	for _, t := range res.Throws {
		if !res.lands(t) {
			return nil, fmt.Errorf("Prechac pattern %q: %v does not land on a beat %s throws on", s, res.format(t), res.catcher(t))
		}
	}
	return res, nil
}

// lands reports whether t lands on a beat its catcher throws on: in beats of
// the whole pattern, whether its height is i·p modulo the jugglers' number.
func (p *Prechac) lands(t PrechacThrow) bool {
	n := p.Jugglers
	return int(t.Height)%n == t.Pass*p.Period()%n
}

// catcher names who catches t, for an error.
func (p *Prechac) catcher(t PrechacThrow) string {
	switch t.Pass {
	case 0:
		return "its thrower"
	case 1:
		return "the next juggler"
	default:
		return fmt.Sprintf("the juggler %d on", t.Pass)
	}
}

// subscriptDigits turns subscript digits into plain ones.
func subscriptDigits(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r >= '₀' && r <= '₉' {
			r = '0' + (r - '₀')
		}
		b.WriteRune(r)
	}
	return b.String()
}

// prechacThrow reads one throw: its height in the thrower's beats, as a
// whole number, a decimal (rounded or cut short, as PrechacThis writes
// 10/3 as 3.3) or a fraction, and the index of the juggler it goes to.
func prechacThrow(height, index string, jugglers int) (PrechacThrow, error) {
	i, err := strconv.Atoi(index)
	if err != nil || i < 0 || i >= jugglers {
		return PrechacThrow{}, fmt.Errorf("pass index %s is not between 0 and %d", index, jugglers-1)
	}
	notMultiple := fmt.Errorf("height %s is not a multiple of 1/%d", height, jugglers)
	var g float64
	if num, den, ok := strings.Cut(height, "/"); ok {
		a, errA := strconv.Atoi(num)
		b, errB := strconv.Atoi(den)
		if errA != nil || errB != nil || b <= 0 || a*jugglers%b != 0 {
			return PrechacThrow{}, notMultiple
		}
		g = float64(a * jugglers / b)
	} else {
		v, err := strconv.ParseFloat(height, 64)
		if err != nil || v < 0 {
			return PrechacThrow{}, fmt.Errorf("height %s is not a number", height)
		}
		// the nearest multiple of 1/jugglers, which written to as many
		// digits, rounded or cut short, must give back what was written
		g = math.Round(v * float64(jugglers))
		_, frac, _ := strings.Cut(height, ".")
		digits := len(frac)
		r := g / float64(jugglers)
		scale := math.Pow(10, float64(digits))
		written := strconv.FormatFloat(v, 'f', digits, 64)
		rounded := strconv.FormatFloat(r, 'f', digits, 64)
		cut := strconv.FormatFloat(math.Trunc(r*scale+1e-9)/scale, 'f', digits, 64)
		if written != rounded && written != cut {
			return PrechacThrow{}, notMultiple
		}
	}
	if g > float64(MaxThrowHeight) {
		return PrechacThrow{}, fmt.Errorf("height %s is too high", height)
	}
	return PrechacThrow{Height: Height(g), Pass: i}, nil
}

// String writes the pattern as its throws, 4.5p 3 3. A pass past the next
// juggler, among more than two, carries its index as a subscript, 3p₂.
func (p *Prechac) String() string {
	parts := make([]string, len(p.Throws))
	for k, t := range p.Throws {
		parts[k] = p.format(t)
	}
	return strings.Join(parts, " ")
}

func (p *Prechac) format(t PrechacThrow) string {
	s := prechacHeight(int(t.Height), p.Jugglers)
	switch {
	case t.Pass == 0:
		return s
	case p.Jugglers == 2:
		return s + "p"
	default:
		return s + "p" + subscript(t.Pass)
	}
}

// subscript writes n in subscript digits.
func subscript(n int) string {
	var b strings.Builder
	for _, r := range strconv.Itoa(n) {
		b.WriteRune('₀' + (r - '0'))
	}
	return b.String()
}

// prechacHeight writes num/den in lowest terms: a whole number, a short
// decimal where there is one (4.5, 2.25), a fraction otherwise (10/3).
func prechacHeight(num, den int) string {
	g := gcd(num, den)
	num, den = num/g, den/g
	if den == 1 {
		return strconv.Itoa(num)
	}
	d := den
	for d%2 == 0 {
		d /= 2
	}
	for d%5 == 0 {
		d /= 5
	}
	if d == 1 {
		return strconv.FormatFloat(float64(num)/float64(den), 'f', -1, 64)
	}
	return fmt.Sprintf("%d/%d", num, den)
}

// Siteswap writes the pattern as a siteswap, checked to be valid: a vanilla
// one when its jugglers throw in turn (4.5p 3 3 is 966), a passing one when
// they throw together (3p 3 is <3p3|33p>). It returns ErrPrechacBetweenBeats
// when they do neither, and also when they throw together but a pass goes
// past the next juggler, which passing notation cannot write either.
func (p *Prechac) Siteswap() (*Siteswap, error) {
	n, period := p.Jugglers, p.Period()
	var notation string
	switch gcd(period, n) {
	case 1:
		heights := make([]Height, period)
		for k, t := range p.Throws {
			heights[k*n%period] = t.Height
		}
		notation = Vanilla(heights...).String()
	case n:
		// juggler j is j·period/n beats behind the first: at beat t it
		// throws the first juggler's throw of beat t - j·period/n.
		// Throws a letter at most can go without commas: <4p3|34p>.
		sep := ""
		for _, th := range p.Throws {
			if int(th.Height)/n > 24 {
				sep = ","
			}
		}
		var sb strings.Builder
		sb.WriteString("<")
		for j := range n {
			if j > 0 {
				sb.WriteString("|")
			}
			delay := j * period / n
			for t := range period {
				if t > 0 {
					sb.WriteString(sep)
				}
				th := p.Throws[((t-delay)%period+period)%period]
				if th.Pass > 1 {
					return nil, fmt.Errorf("%v: %v passes past the next juggler: %w", p, p.format(th), ErrPrechacBetweenBeats)
				}
				sb.WriteString(Height(int(th.Height) / n).String())
				if th.Pass == 1 {
					sb.WriteString("p")
				}
			}
		}
		sb.WriteString(">")
		notation = sb.String()
	default:
		return nil, fmt.Errorf("%v: %w", p, ErrPrechacBetweenBeats)
	}
	s, err := New(notation)
	if err != nil {
		return nil, fmt.Errorf("%v as %s: %w", p, notation, err)
	}
	if !s.Valid {
		return nil, fmt.Errorf("%v as %s is not a valid siteswap: %s", p, notation, s.Error)
	}
	return s, nil
}
