package siteswap

import (
	"fmt"
	"slices"
	"strings"
)

// PolyGenerator generates the polyrhythms of a rhythm (ADR 0006): every
// pattern of the given props whose hands throw at the rhythm's rates, the
// first hand the faster, over a number of cycles, with values up to a
// maximum.
//
// It searches the rhythm's grid as the vanilla generator searches beats: in
// time order every site (a beat a hand throws on) sends its prop to a site
// no other prop lands on, of either hand, at most the maximum value later,
// or is empty (a 0), landing on itself; the heights add up to the props
// times the period. Each pattern is reported once, in its canonical form.
type PolyGenerator struct {
	rhythm      Polyrhythm
	props       int
	cyclesMin   int
	cyclesMax   int
	maxValue    Height
	allowed     []Height
	must        []Height
	patternFunc func(*Siteswap) bool
	stop        func() bool
}

// NewPolyGenerator creates a generator for the polyrhythms of the rhythm
// (reduced here, 6:4 being 3:2) with the props, cycles and values up to
// maxValue.
func NewPolyGenerator(rhythm Polyrhythm, props, cycles int, maxValue Height) PolyGenerator {
	return PolyGenerator{rhythm: rhythm, props: props, cyclesMin: cycles, cyclesMax: cycles, maxValue: maxValue}
}

// WithCycleRange generates the patterns of every number of cycles in
// [cyclesMin, cyclesMax].
func (pg PolyGenerator) WithCycleRange(cyclesMin, cyclesMax int) PolyGenerator {
	pg.cyclesMin, pg.cyclesMax = cyclesMin, cyclesMax
	return pg
}

// WithHeights sets the whole values a pattern may use, 0 for an empty
// hand; a value that is a fraction is not a height and always allowed.
func (pg PolyGenerator) WithHeights(heights []Height) PolyGenerator {
	pg.allowed = heights
	return pg
}

// WithMustHeights requires whole values, a multiset as for
// VanillaGenerator.WithMustHeights.
func (pg PolyGenerator) WithMustHeights(heights []Height) PolyGenerator {
	pg.must = heights
	return pg
}

// WithPatternFunc streams every pattern to fn as it is found, instead of
// collecting them into the slice Generate returns (which stays empty).
// Returning false from fn stops generation.
func (pg PolyGenerator) WithPatternFunc(fn func(*Siteswap) bool) PolyGenerator {
	pg.patternFunc = fn
	return pg
}

// WithStop has the search ask stop at every pattern it considers, kept or
// not, and end once stop reports true. Without it only a pattern fn
// declines ends the search, which may never come when every candidate is
// discarded (a must-include value the search seldom meets).
func (pg PolyGenerator) WithStop(stop func() bool) PolyGenerator {
	pg.stop = stop
	return pg
}

func (pg PolyGenerator) validate() error {
	r := pg.rhythm
	if r.Fast <= r.Slow || r.Slow < 1 {
		return fmt.Errorf("a rhythm is the faster hand's throws to the slower's, like 3:2, not %d:%d", r.Fast, r.Slow)
	}
	if pg.props < 1 {
		return fmt.Errorf("props must be at least 1, got %d", pg.props)
	}
	if pg.cyclesMin < 1 || pg.cyclesMax < pg.cyclesMin {
		return fmt.Errorf("cycles must be a range from 1, got %d to %d", pg.cyclesMin, pg.cyclesMax)
	}
	if pg.maxValue < 1 {
		return fmt.Errorf("the highest value must be at least 1")
	}
	return nil
}

// Generate generates the patterns, in ascending order of notation unless
// they are streamed.
func (pg PolyGenerator) Generate() (res []*Siteswap, err error) {
	if err := pg.validate(); err != nil {
		return nil, err
	}
	yield := pg.patternFunc
	if yield == nil {
		yield = func(s *Siteswap) bool {
			res = append(res, s)
			return true
		}
	}
	for cycles := pg.cyclesMin; cycles <= pg.cyclesMax; cycles++ {
		if !pg.generate(cycles, yield) {
			break
		}
	}
	if pg.patternFunc == nil {
		slices.SortFunc(res, func(a, b *Siteswap) int { return strings.Compare(a.Notation, b.Notation) })
	}
	return res, nil
}

// polySite is a beat a hand throws on.
type polySite struct{ at, hand int }

// generate searches the patterns of the given cycles, reporting false once
// yield has declined one.
func (pg PolyGenerator) generate(cycles int, yield func(*Siteswap) bool) bool {
	g := gcd(pg.rhythm.Fast, pg.rhythm.Slow)
	a, b := pg.rhythm.Fast/g, pg.rhythm.Slow/g
	unit := polyUnit(b)
	cycle := 2 * a * unit
	period := cycles * cycle
	maxGrid := int(pg.maxValue) * unit

	var sites []polySite
	index := map[polySite]int{}
	for t := range period {
		for hand, every := range []int{2 * unit, cycle / b} {
			if t%every == 0 {
				index[polySite{t, hand}] = len(sites)
				sites = append(sites, polySite{t, hand})
			}
		}
	}
	allowed := map[Height]bool{}
	for _, h := range pg.allowed {
		allowed[h] = true
	}
	// a whole value in the allowed heights, if they are restricted
	ok := func(h int) bool {
		return len(pg.allowed) == 0 || h%unit != 0 || allowed[Height(h/unit)]
	}

	heights := make([]int, len(sites))
	targets := make([]int, len(sites))
	covered := make([]bool, len(sites))
	seen := map[string]bool{}
	running := true
	var search func(i, budget int)
	search = func(i, budget int) {
		if !running || budget < 0 || budget > (len(sites)-i)*maxGrid {
			return
		}
		if i == len(sites) {
			if budget == 0 {
				running = pg.emit(sites, heights, targets, period, cycle, unit, seen, yield)
			}
			return
		}
		s := sites[i]
		// empty: a 0 lands on its own site
		if !covered[i] && ok(0) {
			covered[i] = true
			heights[i], targets[i] = 0, i
			search(i+1, budget)
			covered[i] = false
		}
		for h := 1; h <= maxGrid && h <= budget; h++ {
			for hand := range 2 {
				j, isSite := index[polySite{(s.at + h) % period, hand}]
				if !isSite || covered[j] || !ok(h) {
					continue
				}
				covered[j] = true
				heights[i], targets[i] = h, j
				search(i+1, budget-h)
				covered[j] = false
			}
		}
	}
	search(0, pg.props*period)
	return running
}

// emit builds the pattern the search found and hands it to yield, the
// first time its canonical form comes up, if it has the required values.
func (pg PolyGenerator) emit(
	sites []polySite, heights, targets []int, period, cycle, unit int,
	seen map[string]bool, yield func(*Siteswap) bool,
) bool {
	if pg.stop != nil && pg.stop() {
		return false
	}
	p := newPattern(period, 2)
	p.step, p.handsPer, p.unit = cycle, 2, unit
	p.sites = make([][]bool, period)
	for t := range p.sites {
		p.sites[t] = make([]bool, 2)
	}
	counts := map[Height]int{}
	for i, s := range sites {
		p.sites[s.at][s.hand] = true
		p.add(s.at, s.hand, patternThrow{height: Height(heights[i]), to: sites[targets[i]].hand})
		if heights[i]%unit == 0 {
			counts[Height(heights[i]/unit)]++
		}
	}
	need := map[Height]int{}
	for _, h := range pg.must {
		need[h]++
	}
	for h, n := range need {
		if counts[h] < n {
			return true
		}
	}
	c := p.canonicalRotation()
	key := c.String()
	if seen[key] {
		return true
	}
	seen[key] = true
	return yield(c.dump())
}
