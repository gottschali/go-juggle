package siteswap

import (
	"cmp"
	"fmt"
	"log"
	"slices"
	"strings"
)

// MultiHandedSiteswap is a siteswap in any notation but plain vanilla:
// multiplex, sync, passing. It keeps the notation as written; what the
// pattern is (valid, prime, excited, its states, composition and canonical
// form) comes from its pattern, which every notation compiles to. For a
// plain vanilla siteswap, use VanillaSiteswap.
type MultiHandedSiteswap struct {
	props     int
	maxHeight Height
	// beats[beat][hand] are the throws, as written: one per notation beat,
	// the hands of every juggler one after another.
	beats [][][]generalThrow
	// flags are the notation's kind: multiplex, sync, passing, asterisk.
	flags Flags
	// jugglers is the number of jugglers, jugglerHands each one's hands.
	jugglers     int
	jugglerHands []int
}

// Dump implements [dumper]
func (s *MultiHandedSiteswap) Dump() *Siteswap {
	prime, repeated, excited := false, false, false
	var normalized string
	var composition []string
	if p, err := s.pattern(); err == nil {
		prime, repeated, excited = p.prime(), p.repeated(), p.excited()
		normalized = p.canonical().String()
		for _, part := range p.composition() {
			composition = append(composition, part.String())
		}
		if prime {
			// as written, an asterisk pattern too
			composition = []string{s.String()}
		}
	}
	return &Siteswap{
		Flags:       s.flags,
		Notation:    s.String(),
		Name:        s.Name(),
		Valid:       true,
		Error:       "",
		Props:       s.props,
		Jugglers:    s.jugglers,
		Period:      s.Period(),
		MaxHeight:   s.maxHeight,
		Heights:     s.heights(),
		IsPrime:     prime,
		IsRepeated:  repeated,
		States:      s.States(),
		IsExcited:   excited,
		Normalized:  normalized,
		Entry:       "",
		Exit:        "",
		Composition: composition,
		Orbits:      nil,
		FullOrbits:  nil,
		Difficulty:  420.0, // TODO
		Multiplex:   s.multiplex(),

		CatchesPerPeriod: s.CatchesPerPeriod(),
		CatchesPerMinute: s.CatchesPerMinute(),
	}
}

// init finds the highest throw.
func (s *MultiHandedSiteswap) init() {
	for _, beat := range s.beats {
		for _, handThrows := range beat {
			for _, t := range handThrows {
				s.maxHeight = max(s.maxHeight, t.height)
			}
		}
	}
}

// Multiplex creates a multiplex siteswap from the given heights
func Multiplex(heights ...[]Height) *MultiHandedSiteswap {
	// normalize heights within [ ] by sorting descending
	// No 0 can be contained in [ ]
	normalized := make([][]Height, len(heights))
	for i, hs := range heights {
		// clone: the caller may reuse its slices, and DeleteFunc/SortFunc
		// below would otherwise mutate the caller's backing arrays
		hs = slices.Clone(hs)
		if len(hs) > 1 {
			hs = slices.DeleteFunc(hs, func(h Height) bool {
				return h == 0
			})
		}
		if len(hs) == 0 {
			hs = []Height{0}
		}
		slices.SortFunc(hs, func(x, y Height) int {
			return -cmp.Compare(x, y)
		})
		normalized[i] = hs
	}
	s := &MultiHandedSiteswap{
		beats:        make([][][]generalThrow, len(normalized)),
		flags:        Flags{Multiplex: true},
		jugglers:     1,
		jugglerHands: []int{1},
	}
	total := 0
	for i, hs := range normalized {
		s.beats[i] = make([][]generalThrow, 1)
		for _, h := range hs {
			s.beats[i][0] = append(s.beats[i][0], generalThrow{height: h})
			total += int(h)
		}
	}
	s.props = total / s.Period()
	s.init()
	return s
}

// find the multiplex number
func (s *MultiHandedSiteswap) multiplex() (m int) {
	for _, b := range s.beats {
		for _, handThrows := range b {
			m = max(len(handThrows), m)
		}
	}
	return m
}

// heights returns the distinct throw heights, ascending: a multiplex
// throw's heights each count, and a crossing sync throw (4x) is its height.
func (s *MultiHandedSiteswap) heights() []Height {
	var hs []Height
	for _, beat := range s.beats {
		for _, handThrows := range beat {
			for _, t := range handThrows {
				hs = append(hs, t.height)
			}
		}
	}
	return distinctHeights(hs)
}

// Period returns the period of the siteswap
func (s *MultiHandedSiteswap) Period() int {
	return len(s.beats)
}

// IsExcited returns true if the siteswap is excited (not visiting ground
// state); see pattern.ground for what ground means with several hands.
func (s *MultiHandedSiteswap) IsExcited() bool {
	p, err := s.pattern()
	return err == nil && p.excited()
}

func prefixSum(xs []int) (ps []int) {
	ps = make([]int, len(xs)+1)
	for i, x := range xs {
		ps[i+1] = ps[i] + x
	}
	return
}

// fromParser fills the siteswap from what the parser read: the throws of
// hand i of juggler j go to beats[beat][prefixSum(p.hands)[j] + i].
func (s *MultiHandedSiteswap) fromParser(p parser) error {
	numJugglers := p.juggler
	s.jugglers = numJugglers
	s.flags = p.flags
	s.beats = make([][][]generalThrow, p.numBeats)
	s.jugglerHands = append([]int(nil), p.hands...)
	ps := prefixSum(s.jugglerHands)
	totalHands := ps[numJugglers]
	for i := range p.numBeats {
		s.beats[i] = make([][]generalThrow, totalHands)
		for h := range totalHands {
			s.beats[i][h] = make([]generalThrow, 0)
		}
	}
	heightAccum := 0
	for _, t := range p.throws {
		fromHand := ps[t.source.juggler] + t.source.hand
		t.target.juggler = (t.target.juggler % numJugglers)
		s.beats[t.beat][fromHand] = append(s.beats[t.beat][fromHand], t)
		heightAccum += int(t.height)
	}
	// Every prop is in the air for as many beats as its throws add up to,
	// so the props of all jugglers together are the total height over the
	// period in beats, which a sync pair counts as two (see pattern).
	beats := s.Period()
	if s.flags.Sync {
		beats *= 2
	}
	if heightAccum%beats == 0 {
		s.props = heightAccum / beats
	}
	s.init()
	return nil
}

func (s *MultiHandedSiteswap) byJuggler() [][][][]generalThrow {
	result := make([][][][]generalThrow, s.jugglers)
	// initialize result for every juggler to the same slice structure as s.beats
	for j := range result {
		result[j] = make([][][]generalThrow, len(s.beats))
		for i := range result[j] {
			result[j][i] = make([][]generalThrow, len(s.beats[i]))
		}
	}
	// distribute throws to jugglers
	for i, beat := range s.beats {
		for _, handThrows := range beat {
			for _, throw := range handThrows {
				j := throw.source.juggler
				h := throw.source.hand
				if j >= len(result) {
					log.Printf("throw juggler index %d exceeds number of jugglers %d", j, len(result))
					continue
				}
				result[j][i][h] = append(result[j][i][h], throw)
			}
		}
	}

	return result
}

// String returns a string representation of the siteswap
// using standard notation: <...> for passing, (...) for synchronous, [...] for multiplex
func (s MultiHandedSiteswap) String() string {
	var sb strings.Builder
	if s.flags.Passing {
		sb.WriteString("<")
	}
	byJugglers := s.byJuggler()
	for juggler, beats := range byJugglers {
		for _, beat := range beats {
			if s.flags.Sync {
				sb.WriteString("(")
			}
			for hand, handThrows := range beat {
				if len(handThrows) == 0 {
					continue
				}
				if hand > 0 {
					sb.WriteString(",")
				}
				if len(handThrows) > 1 {
					sb.WriteString("[")
				}
				for _, throw := range handThrows {
					sb.WriteString(throw.String())
				}
				if len(handThrows) > 1 {
					sb.WriteString("]")
				}
			}
			if s.flags.Sync {
				sb.WriteString(")")
			}
		}
		if s.flags.Passing && juggler < len(byJugglers)-1 {
			sb.WriteString("|")
		}
	}
	if s.flags.Passing {
		sb.WriteString(">")
	}
	if s.flags.asterisk {
		sb.WriteString("*")
	}
	return sb.String()
}

// Validate implements [validator]: the throws are in range, a pass only
// in a passing pattern, and every hand catches what it throws
// (pattern.validate), which also catches an x sending a prop to a hand
// that has nothing to throw.
func (s *MultiHandedSiteswap) Validate() error {
	if len(s.beats) == 0 {
		return fmt.Errorf("siteswap cannot be empty")
	}
	for _, beat := range s.beats {
		for _, handThrows := range beat {
			for _, throw := range handThrows {
				if throw.height > MaxThrowHeight {
					return fmt.Errorf("exceeds maximum throw height: %d", throw.height)
				}
				if throw.passed && !s.flags.Passing {
					return fmt.Errorf("throw is passed but siteswap is not passing: %s", throw)
				}
			}
		}
	}
	if s.flags.Passing && s.jugglers < 2 {
		return fmt.Errorf("passing siteswap requires at least 2 jugglers, got %d", s.jugglers)
	}
	if !s.flags.Passing && s.jugglers > 1 {
		return fmt.Errorf("non-passing siteswap cannot have more than 1 juggler, got %d", s.jugglers)
	}
	for juggler, highestHandIdx := range s.jugglerHands {
		if highestHandIdx < 0 {
			return fmt.Errorf("juggler %d has no hands", juggler)
		}
	}
	p, err := s.pattern()
	if err != nil {
		return err
	}
	return p.validate()
}

// States returns the states the siteswap passes through when it has one
// hand, a multiplex: how many props land on each coming beat. With more
// hands a state has a row per hand (pattern.states), which State has no
// room for, so there are none.
func (s *MultiHandedSiteswap) States() (sts []State) {
	p, err := s.pattern()
	if err != nil || p.hands != 1 {
		return nil
	}
	for _, st := range p.states() {
		sts = append(sts, multiplexState(st[0]).TrimRight())
	}
	return sts
}
