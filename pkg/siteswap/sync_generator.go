package siteswap

import (
	"fmt"
	"maps"
	"slices"
)

// SyncGenerator generates solo sync siteswaps, by sliding vanilla ones.
//
// An async pattern's even beats are one hand's and its odd beats the
// other's. Moving every odd beat one beat earlier makes it sync: a throw
// from the moved hand to the other (an odd height) gets a beat longer, a
// throw the other way a beat shorter, and a throw back to its own hand (an
// even height) stays. 51 becomes (4x,2x), 3 (as 33) becomes (2x,4x).
//
// Every sync pattern of n pairs slides back to a vanilla pattern of 2n
// beats, so sliding every vanilla pattern of 2n beats, from both of its
// odd and even starts, finds every sync pattern of n pairs. A 1 from the
// unmoved hand would become a 0x and has no sync pattern; the duplicates
// (rotations, and mirrors, which are the same pattern juggled the other way
// round) are removed by the canonical form.
//
// A multiplex slides throw by throw, so sliding the vanilla multiplex
// patterns gives the sync multiplex ones: [43] from the moved hand becomes
// [4x,4].
type SyncGenerator struct {
	props          int
	multiplex      int
	periodMin      int
	periodMax      int
	allowedHeights []Height
	mustHeights    []Height
	patternFunc    func(*Siteswap) bool
	stop           func() bool
}

// NewSyncGenerator creates a generator for sync siteswaps of the given
// number of props, period in pairs, and throws up to maxHeight.
func NewSyncGenerator(props, period int, maxHeight Height) SyncGenerator {
	heights := make([]Height, 0, maxHeight+1)
	for h := Height(0); h <= maxHeight; h++ {
		heights = append(heights, h)
	}
	return SyncGenerator{props: props, multiplex: 1, periodMin: period, periodMax: period, allowedHeights: heights}
}

// WithMultiplex allows up to multiplex props thrown at once by a hand.
func (sg SyncGenerator) WithMultiplex(multiplex int) SyncGenerator {
	sg.multiplex = multiplex
	return sg
}

// WithPeriodRange generates the patterns of every period, in pairs, in
// [periodMin, periodMax].
func (sg SyncGenerator) WithPeriodRange(periodMin, periodMax int) SyncGenerator {
	sg.periodMin, sg.periodMax = periodMin, periodMax
	return sg
}

// WithHeights sets the throw heights a pattern may use; an empty hand
// counts as a 0. Odd heights are allowed but never occur in sync.
func (sg SyncGenerator) WithHeights(heights []Height) SyncGenerator {
	sg.allowedHeights = heights
	return sg
}

// WithMustHeights requires the given heights, a multiset as for
// VanillaGenerator.WithMustHeights, counted over the pattern's pairs.
func (sg SyncGenerator) WithMustHeights(heights []Height) SyncGenerator {
	sg.mustHeights = heights
	return sg
}

// WithPatternFunc streams every pattern to fn as it is found, instead of
// collecting them into the slice Generate returns (which stays empty).
// Returning false from fn stops generation.
func (sg SyncGenerator) WithPatternFunc(fn func(*Siteswap) bool) SyncGenerator {
	sg.patternFunc = fn
	return sg
}

// WithStop has the search ask stop at every pattern it considers, kept or
// not, and end once stop reports true. Without it only a pattern fn
// declines ends the search, which may never come when every candidate is
// discarded (heights the slides seldom keep).
func (sg SyncGenerator) WithStop(stop func() bool) SyncGenerator {
	sg.stop = stop
	return sg
}

// Generate generates the sync patterns, one per canonical form, in
// ascending order of notation unless they are streamed.
func (sg SyncGenerator) Generate() (res []*Siteswap, err error) {
	if err := sg.validate(); err != nil {
		return nil, err
	}
	yield := sg.patternFunc
	if yield == nil {
		yield = func(s *Siteswap) bool {
			res = append(res, s)
			return true
		}
	}
	allowed := make(map[Height]bool, len(sg.allowedHeights))
	for _, h := range sg.allowedHeights {
		allowed[h] = true
	}
	sources := slideSources(allowed)
	if len(sources) == 0 || sources[len(sources)-1] < Height(sg.props) {
		return res, nil
	}
	for n := sg.periodMin; n <= sg.periodMax; n++ {
		seen := map[string]bool{}
		// emit slides src from start and passes the pattern on, the first
		// time its canonical form comes up; false once generation stops.
		emit := func(src *pattern, start int) bool {
			if sg.stop != nil && sg.stop() {
				return false
			}
			p := slide(src, start)
			if p == nil || !sg.admits(p, allowed) {
				return true
			}
			c := p.sorted().canonicalRotation()
			key := c.String()
			if seen[key] {
				return true
			}
			seen[key] = true
			return yield(c.dump())
		}
		running := true
		if sg.multiplex > 1 {
			// The walks are every rotation of every pattern, so each is
			// already slid from both starts.
			for _, src := range generateMultiplexWalks(
				uint(sg.props), uint(2*n), sources[len(sources)-1], uint(sg.multiplex), nil,
			) {
				if running = emit(src, 0); !running {
					break
				}
			}
		} else {
			g := NewGenerator(sg.props, 2*n, 0).WithHeights(sources).
				WithPatternFunc(func(v *VanillaSiteswap) bool {
					src := v.pattern()
					running = emit(src, 0) && emit(src, 1)
					return running
				})
			if _, err := g.Generate(); err != nil {
				return nil, err
			}
		}
		if !running {
			break
		}
	}
	if sg.patternFunc == nil {
		slices.SortFunc(res, byNotation)
	}
	return res, nil
}

// validate checks the parameters Generate needs to be able to run at all.
func (sg SyncGenerator) validate() error {
	if sg.props < 1 {
		return fmt.Errorf("props must be at least 1, got %d", sg.props)
	}
	if sg.multiplex < 1 {
		return fmt.Errorf("multiplex must be at least 1, got %d", sg.multiplex)
	}
	if sg.periodMin < 1 {
		return fmt.Errorf("period must be at least 1, got %d", sg.periodMin)
	}
	if sg.periodMax < sg.periodMin {
		return fmt.Errorf("periodMax %d must be greater than or equal to periodMin %d", sg.periodMax, sg.periodMin)
	}
	if len(sg.allowedHeights) == 0 {
		return fmt.Errorf("no heights allowed")
	}
	if maxHeight := slices.Max(sg.allowedHeights); maxHeight < Height(sg.props) {
		return fmt.Errorf("cannot juggle with maxHeight %d less than the number of props %d", maxHeight, sg.props)
	}
	return nil
}

// slideSources are the vanilla heights that can slide to an allowed sync
// height: an even one stays, an odd one becomes the even height below or
// above it, depending on the hand.
func slideSources(allowed map[Height]bool) []Height {
	var out []Height
	top := Height(0)
	for h := range allowed {
		top = max(top, h)
	}
	for h := Height(0); h <= top+1; h++ {
		if h%2 == 0 && allowed[h] || h%2 == 1 && (allowed[h-1] || allowed[h+1]) {
			out = append(out, h)
		}
	}
	return out
}

// slide is the sync pattern the one-handed pattern src makes, starting at
// beat start, with its odd beats moved one beat earlier (see
// SyncGenerator). It is nil where a 1 from an even beat would become a 0x.
func slide(src *pattern, start int) *pattern {
	n := src.period
	p := newPattern(n, 2)
	p.step, p.handsPer = 2, 2
	for t := range n {
		hand := t % 2
		for _, th := range src.throws[(t+start)%n][0] {
			height, to := th.height, hand
			if height%2 == 1 {
				to = 1 - hand
				if hand == 0 {
					height--
				} else {
					height++
				}
				if height == 0 {
					return nil
				}
			}
			p.add(t-hand, hand, patternThrow{height: height, to: to})
		}
	}
	return p
}

// admits reports whether the pattern uses only allowed heights, an empty
// hand counting as a 0, and every required one as often as required.
func (sg SyncGenerator) admits(p *pattern, allowed map[Height]bool) bool {
	counts := map[Height]int{}
	for _, t := range p.throwingBeats() {
		for _, throws := range p.throws[t] {
			if len(throws) == 0 {
				counts[0]++
			}
			for _, th := range throws {
				counts[th.height]++
			}
		}
	}
	for h := range counts {
		if !allowed[h] {
			return false
		}
	}
	need := map[Height]int{}
	for _, h := range sg.mustHeights {
		need[h]++
	}
	for h, c := range need {
		if counts[h] < c {
			return false
		}
	}
	return true
}

// Slide moves one hand of a pattern a beat (see SyncGenerator): an async
// pattern becomes sync, from each of its two starts, and a sync pattern
// async, either hand moved. The distinct valid patterns that come out are returned, in their
// canonical form, sorted.
func Slide(notation string) ([]*Siteswap, error) {
	v, p, err := read(notation)
	if err != nil {
		return nil, err
	}
	if v != nil {
		p = v.pattern()
	}
	patterns, err := slidePatterns(p, notation)
	if err != nil {
		return nil, err
	}
	res := make([]*Siteswap, 0, len(patterns))
	for _, p := range patterns {
		res = append(res, p.dump())
	}
	return res, nil
}

func slidePatterns(p *pattern, notation string) ([]*pattern, error) {
	if p.jugglers() != 1 || p.poly() {
		return nil, fmt.Errorf("only one juggler's async or sync patterns slide")
	}
	var slid []*pattern
	if p.handsPer == 1 {
		src := p
		if src.period%2 == 1 {
			src = src.part(append(src.throwingBeats(), src.throwingBeats()...))
		}
		for start := range 2 {
			if q := slide(src, start); q != nil {
				slid = append(slid, q)
			}
		}
	} else {
		// either hand can be the one moved: the mirror moves the first
		for _, src := range []*pattern{p, p.mirror()} {
			if q := unslide(src); q != nil {
				slid = append(slid, q)
			}
		}
	}
	found := map[string]*pattern{}
	for _, q := range slid {
		if q.validate() != nil {
			continue
		}
		c := q.canonical()
		if key := c.String(); found[key] == nil {
			found[key] = c
		}
	}
	if len(found) == 0 {
		return nil, fmt.Errorf("%s does not slide: a 1 from the hand that stays would land at once", notation)
	}
	res := make([]*pattern, 0, len(found))
	for _, notation := range slices.Sorted(maps.Keys(found)) {
		res = append(res, found[notation])
	}
	return res, nil
}

// unslide is the async pattern a sync one makes with its second hand's
// throws a beat later: a throw crossing from the first hand gets a beat
// longer, one crossing from the second a beat shorter. It is nil where a
// throw would land at once.
func unslide(p *pattern) *pattern {
	n := p.period / p.step
	q := newPattern(2*n, 1)
	for i := range n {
		for hand := range 2 {
			for _, th := range p.throws[i*p.step][hand] {
				h := int(th.height)
				if th.to != hand {
					h += 1 - 2*hand // +1 from the first hand, -1 from the second
				}
				if h <= 0 {
					return nil
				}
				q.add(2*i+hand, 0, patternThrow{height: Height(h)})
			}
		}
	}
	return q
}
