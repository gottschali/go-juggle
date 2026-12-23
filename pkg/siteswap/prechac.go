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
	"cmp"
	"errors"
	"fmt"
	"math"
	"regexp"
	"slices"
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
	if jugglers < 2 || jugglers > maxPrechacJugglers {
		return nil, fmt.Errorf("a Prechac pattern needs 2 to %d jugglers, not %d", maxPrechacJugglers, jugglers)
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

// fourHandedWords names s's throws juggled four handed, in its Prechac
// order, or none for an even period.
func (s *VanillaSiteswap) fourHandedWords() []string {
	p, err := s.Prechac(2)
	if err != nil {
		return nil
	}
	return p.Words()
}

// fourHandedWord is what jugglers call a throw of two jugglers taking
// turns, by its height in beats of the whole pattern, as passist names
// them; "" for one with no name.
func fourHandedWord(h Height) string {
	return map[Height]string{
		2: "zip", 4: "flip", 5: "zap", 6: "self", 7: "single pass",
		8: "heff", 9: "double pass", 10: "triple self", 11: "triple pass",
	}[h]
}

// Words names the throws of a pattern of two jugglers taking turns, a
// throw with no name by its number: double pass, self, self for 4.5p 3 3.
// Other patterns have none.
func (p *Prechac) Words() []string {
	if p.Jugglers != 2 || p.Period()%2 == 0 {
		return nil
	}
	out := make([]string, len(p.Throws))
	for k, t := range p.Throws {
		if out[k] = fourHandedWord(t.Height); out[k] == "" {
			out[k] = p.format(t)
		}
	}
	return out
}

// vanilla is the siteswap the jugglers juggle between them when they take
// turns, the period and their number being coprime: 966 for 4.5p 3 3.
func (p *Prechac) vanilla() *VanillaSiteswap {
	n, period := p.Jugglers, p.Period()
	heights := make([]Height, period)
	for k, t := range p.Throws {
		heights[k*n%period] = t.Height
	}
	return Vanilla(heights...)
}

// canonical is the pattern in its canonical rotation: for jugglers taking
// turns, that of its vanilla siteswap (4.5p 3 3, of 966, for 3 4.5p 3);
// else the rotation with the highest throws first, a pass before a self.
func (p *Prechac) canonical() *Prechac {
	n, period := p.Jugglers, p.Period()
	if gcd(period, n) == 1 {
		if c, err := p.vanilla().Normalize().Prechac(n); err == nil {
			return c
		}
	}
	best := p.Throws
	for r := 1; r < period; r++ {
		rot := append(slices.Clone(p.Throws[r:]), p.Throws[:r]...)
		if slices.CompareFunc(rot, best, comparePrechacThrows) < 0 {
			best = rot
		}
	}
	return &Prechac{Jugglers: n, Throws: best}
}

// comparePrechacThrows puts the higher throw first, then a pass before a
// self, then the pass to a juggler further on.
func comparePrechacThrows(a, b PrechacThrow) int {
	if c := cmp.Compare(b.Height, a.Height); c != 0 {
		return c
	}
	return cmp.Compare(b.Pass, a.Pass)
}

// dump is what New reports for a pattern written, as notation, in Prechac
// notation. Jugglers throwing together are a passing siteswap, reported as
// one; otherwise the facts are the pattern's own, its jugglers its own, its
// canonical form in Prechac notation, and, for jugglers taking turns, the
// vanilla siteswap they juggle between them, whose page shows the rest.
func (p *Prechac) dump(notation string) (*Siteswap, error) {
	c := p.canonical()
	n, period := p.Jugglers, p.Period()
	if gcd(period, n) == n {
		ss, err := p.Siteswap()
		if err != nil && !errors.Is(err, ErrPrechacBetweenBeats) {
			return nil, err
		}
		if err == nil {
			ss.Notation, ss.Prechac, ss.AsSiteswap = notation, c.String(), ss.Normalized
			ss.IsNormalized = false // its canonical form is in passing notation
			ss.Flags.Prechac = true
			return ss, nil
		}
	}
	sum, top := 0, 0
	for _, t := range p.Throws {
		sum += int(t.Height)
		top = max(top, int(t.Height))
	}
	s := &Siteswap{
		Notation:     notation,
		Valid:        true,
		Props:        sum / period,
		Jugglers:     n,
		Period:       period,
		MaxHeight:    Height((top + n - 1) / n),
		Normalized:   c.String(),
		IsNormalized: p.String() == c.String(),
		Prechac:      c.String(),
		Flags:        Flags{Passing: true, Prechac: true},
	}
	if gcd(period, n) == 1 {
		s.AsSiteswap = p.vanilla().Normalize().String()
		s.PrechacWords = c.Words()
	}
	return s, nil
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
var prechacThisThrow = regexp.MustCompile(`^p\(\s*([0-9./]+)\s*,\s*([0-9]+)\s*,\s*[0-9./-]+\s*\)$`)

// prechacToken matches one throw as Prechac notation writes it: a value
// (4, 4.5, 16/3, 5¹⁄₃, a letter), and p for a pass with its index after it,
// in digits or as a subscript.
var prechacToken = regexp.MustCompile(`^([0-9a-o./⁄⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉]+?)(?:([pP])([0-9₀-₉]*))?$`)

// prechacPrefix matches the number of jugglers written before a Prechac
// pattern, 3: 7/3p2 5/3p1.
var prechacPrefix = regexp.MustCompile(`^\s*([0-9]+)\s*:\s*`)

// defaultPrechacJugglers is how many jugglers a Prechac pattern without a
// prefix has.
const defaultPrechacJugglers = 2

// maxPrechacJugglers bounds the jugglers a Prechac pattern is read for.
const maxPrechacJugglers = 10

// looksLikePrechac reports whether notation is written in Prechac notation
// rather than another (ADR 0012): it starts with a number of jugglers, 3:,
// or is PrechacThis's [p(...)], or, outside every other notation's
// brackets, has a pass or a fraction. Text with no such marker is read as
// before: 5 3 1 is no pattern for two jugglers.
func looksLikePrechac(notation string) bool {
	s := strings.TrimSpace(notation)
	switch {
	case prechacPrefix.MatchString(s), strings.HasPrefix(s, "[p("):
		return true
	case strings.ContainsAny(s, "<({["):
		return false
	}
	return strings.ContainsAny(s, "pP./⁄")
}

// readPrechac reads a Prechac pattern as New does: its jugglers from its
// prefix, two without one.
func readPrechac(notation string) (*Prechac, error) {
	jugglers := defaultPrechacJugglers
	if m := prechacPrefix.FindStringSubmatch(notation); m != nil {
		n, err := strconv.Atoi(m[1])
		if err != nil {
			return nil, fmt.Errorf("Prechac pattern %q: %w", notation, err)
		}
		jugglers = n
	}
	return ParsePrechac(notation, jugglers)
}

// ParsePrechac reads a Prechac pattern of the given number of jugglers,
// unless it starts with a number of its own (3: ...), which then counts.
// It is written as its throws, like 4.5p 3 3, with spaces or commas between
// them, 3p2 or 3p₂ for a pass two jugglers on, and a height between beats
// as a decimal (rounding to it), 16/3 or 5¹⁄₃; or as PrechacThis writes it,
// [p(4.5,1,7),p(3,0,3),p(3,0,3)]. It is checked: every throw lands where
// its catcher throws, and no two land together. A sequence written twice
// over is not shortened, the jugglers' spacing being a share of the
// period: 3p 3 3p 3 is valid, its jugglers two beats apart, 3p 3 is not.
func ParsePrechac(s string, jugglers int) (*Prechac, error) {
	trimmed := strings.TrimSpace(s)
	if m := prechacPrefix.FindStringSubmatch(trimmed); m != nil {
		n, err := strconv.Atoi(m[1])
		if err != nil {
			return nil, fmt.Errorf("Prechac pattern %q: %w", s, err)
		}
		jugglers = n
		trimmed = trimmed[len(m[0]):]
	}
	if jugglers < 2 || jugglers > maxPrechacJugglers {
		return nil, fmt.Errorf("a Prechac pattern needs 2 to %d jugglers, not %d", maxPrechacJugglers, jugglers)
	}
	res := &Prechac{Jugglers: jugglers}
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
	if err := res.validate(); err != nil {
		return nil, fmt.Errorf("Prechac pattern %q: %w", s, err)
	}
	return res, nil
}

// validate checks every throw lands on a beat its catcher throws on, and
// that each of those beats catches one prop: the landings, counted in the
// catcher's own beats, are every beat of the period once.
func (p *Prechac) validate() error {
	n, period := p.Jugglers, p.Period()
	caught := make([]int, period)
	for k, t := range p.Throws {
		if !p.lands(t) {
			return fmt.Errorf("%v does not land on a beat %s throws on", p.format(t), p.catcher(t))
		}
		// the catcher is Pass·period/n beats behind, so the throw lands
		// on its beat k + (Height - Pass·period)/n
		at := k + (int(t.Height)-t.Pass*period)/n
		caught[((at%period)+period)%period]++
	}
	for k, c := range caught {
		if c != 1 {
			return fmt.Errorf("%d props land on beat %d, which throws one", c, k+1)
		}
	}
	return nil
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

// prechacThrow reads one throw: its height in the thrower's beats, as the
// values of a polyrhythm are read (parseValue: 4, 16/3, 5¹⁄₃), or as a
// decimal, the one multiple of 1/jugglers that rounds to it, and the index
// of the juggler it goes to (ADR 0012).
func prechacThrow(height, index string, jugglers int) (PrechacThrow, error) {
	i, err := strconv.Atoi(index)
	if err != nil || i < 0 || i >= jugglers {
		return PrechacThrow{}, fmt.Errorf("pass index %s is not between 0 and %d", index, jugglers-1)
	}
	notMultiple := fmt.Errorf("height %s is not a multiple of 1/%d", height, jugglers)
	var g int
	if _, frac, ok := strings.Cut(height, "."); ok {
		v, err := strconv.ParseFloat(height, 64)
		if err != nil || v < 0 || len(frac) > 6 {
			return PrechacThrow{}, fmt.Errorf("height %s is not a number", height)
		}
		g = int(math.Round(v * float64(jugglers)))
		rounded := strconv.FormatFloat(float64(g)/float64(jugglers), 'f', len(frac), 64)
		if rounded != strconv.FormatFloat(v, 'f', len(frac), 64) {
			return PrechacThrow{}, notMultiple
		}
	} else {
		v, err := parseValue(height)
		if err != nil {
			return PrechacThrow{}, fmt.Errorf("height %s is not a number", height)
		}
		if v.num*jugglers%v.den != 0 {
			return PrechacThrow{}, notMultiple
		}
		g = v.num * jugglers / v.den
	}
	if g > int(MaxThrowHeight) {
		return PrechacThrow{}, fmt.Errorf("height %s is too high", height)
	}
	return PrechacThrow{Height: Height(g), Pass: i}, nil
}

// String writes the pattern as its throws, 4.5p 3 3, after its number of
// jugglers unless that is two: 3: 7/3p2 5/3p1. Two jugglers who only throw
// whole selves get it written too, 2: 9 6 6, which would otherwise read as
// no Prechac pattern at all (looksLikePrechac). A pass past the next
// juggler, among more than two, carries its index, 3p2.
func (p *Prechac) String() string {
	parts := make([]string, len(p.Throws))
	for k, t := range p.Throws {
		parts[k] = p.format(t)
	}
	out := strings.Join(parts, " ")
	marked := slices.ContainsFunc(p.Throws, func(t PrechacThrow) bool {
		return t.Pass > 0 || int(t.Height)%p.Jugglers != 0
	})
	if p.Jugglers != defaultPrechacJugglers || !marked {
		out = fmt.Sprintf("%d: %s", p.Jugglers, out)
	}
	return out
}

func (p *Prechac) format(t PrechacThrow) string {
	s := prechacHeight(int(t.Height), p.Jugglers)
	switch {
	case t.Pass == 0:
		return s
	case p.Jugglers == 2:
		return s + "p"
	default:
		return s + "p" + strconv.Itoa(t.Pass)
	}
}

// prechacHeight writes num/den: one decimal digit where that is exact,
// 4.5, which jugglers know, else as a polyrhythm's value, 5¹⁄₃ (ADR 0012).
func prechacHeight(num, den int) string {
	v := newValue(num, den)
	switch v.den {
	case 1, 2, 5, 10:
		return strconv.FormatFloat(float64(v.num)/float64(v.den), 'f', -1, 64)
	}
	return formatValue(v)
}

// Siteswap writes the pattern as a siteswap, checked to be valid: a vanilla
// one when its jugglers throw in turn (4.5p 3 3 is 966), a passing one when
// they throw together (3p 3 is <3p3|33p>), a pass past the next juggler
// naming its catcher (pC). It returns ErrPrechacBetweenBeats when they do
// neither.
func (p *Prechac) Siteswap() (*Siteswap, error) {
	n, period := p.Jugglers, p.Period()
	var notation string
	switch gcd(period, n) {
	case 1:
		notation = p.vanilla().String()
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
				sb.WriteString(Height(int(th.Height) / n).String())
				if th.Pass > 0 {
					sb.WriteString("p")
				}
				if th.Pass > 1 {
					sb.WriteString(jugglerLetter((j + th.Pass) % n))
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
