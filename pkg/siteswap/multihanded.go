package siteswap

import (
	"cmp"
	"fmt"
	"log"
	"slices"
	"strings"
)

// MultiHandedSiteswap represents a multi-handed (more than one hand) siteswap
// For single-handed siteswaps, use VanillaSiteswap
// TODO: currently it is only partially implemented
// not clear if multiplex should be separate type
type MultiHandedSiteswap struct {
	props     int
	maxHeight Height
	// Add fields as necessary to represent a siteswap
	beats [][][]generalThrow
	// true iff the siteswap contains multiplex throws
	flags Flags
	// number of jugglers in the siteswap
	jugglers     int
	states       []multiplexState
	jugglerHands []int
	totalHeight  int
}

// Dump implements [dumper]
func (s *MultiHandedSiteswap) Dump() *Siteswap {
	prime := false
	if p, err := s.pattern(); err == nil {
		prime = p.prime()
	}
	// A prime pattern is its own composition, as for vanilla.
	var composition []string
	if prime {
		composition = []string{s.String()}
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
		States:      s.States(),
		IsExcited:   s.IsExcited(),
		Normalized:  "", // TODO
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

// minimal common initialization
func (s *MultiHandedSiteswap) init() {
	heightAccum := 0
	for _, beat := range s.beats {
		for _, handThrows := range beat {
			for _, t := range handThrows {
				if t.height > s.maxHeight {
					s.maxHeight = t.height
				}
				heightAccum += int(t.height)
			}
		}
	}
	// TODO(passing)
	s.totalHeight = heightAccum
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
		totalHeight:  0,
	}
	for i, hs := range normalized {
		s.beats[i] = make([][]generalThrow, 1)
		for _, h := range hs {
			if h > s.maxHeight {
				s.maxHeight = h
			}
			s.beats[i][0] = append(s.beats[i][0], generalThrow{height: h})
			s.totalHeight += int(h)
		}
	}
	s.props = s.totalHeight / s.Period()
	return s
}

// BeatHeights returns the throw heights per beat (single juggler).
func (s *MultiHandedSiteswap) BeatHeights() [][]Height {
	heights := make([][]Height, len(s.beats))
	for i, beat := range s.beats {
		for _, handThrows := range beat {
			for _, t := range handThrows {
				heights[i] = append(heights[i], t.height)
			}
		}
	}
	return heights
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

// IsExcited returns true if the siteswap is excited (not visiting ground state)
func (s *MultiHandedSiteswap) IsExcited() bool {
	// i'm not sure if the concept of excited applies to multiplex siteswaps
	if s.flags.Multiplex {
		return false
	}
	// TODO: implement for multi-handed siteswaps
	// i guess a similar logic will work
	// (1,1)(1,1) would be a ground state for 2 handed 4 balls
	if s.flags.MultiHanded() {
		return false
	}
	return !slices.ContainsFunc(s.states, func(st multiplexState) bool {
		return st.IsGroundState()
	})
}

func prefixSum(xs []int) (ps []int) {
	ps = make([]int, len(xs)+1)
	for i, x := range xs {
		ps[i+1] = ps[i] + x
	}
	return
}

// Add throws of a hand to the current beat in the siteswap.
// Helper for the parser
func (s *MultiHandedSiteswap) fromParser(p parser) error {
	// initialize [][]throws   beat, hand
	// hands of multiple jugglers come after each other
	// throws of hand i of juggler j are at ts[beat][prefixSum(p.hands)[j] + i]
	// not really ideal structure but likely to be changed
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
	s.totalHeight = heightAccum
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

// Validate implements [validator]
func (s *MultiHandedSiteswap) Validate() error {
	// - check if 'p' is only used for passes
	// - TODO check if 'x' modifier is used correctly
	// - check that every hand catches what it throws (pattern.validate)
	// What is the interpretation of px / xp together?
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
	// Every hand catching what it throws implies the average test, and
	// holds for passing too, where averaging over the hands doesn't.
	p, err := s.pattern()
	if err != nil {
		return err
	}
	if err := p.validate(); err != nil {
		return err
	}
	// As a temporary workaround
	if !s.flags.MultiHanded() {
		states, err := s.getStates()
		if err != nil {
			return fmt.Errorf("failed to get states: %w", err)
		}
		s.states = states
	} else {
		s.states = []multiplexState{}
	}
	return nil
}

func (s *MultiHandedSiteswap) getStates() ([]multiplexState, error) {
	if s.flags.MultiHanded() {
		return nil, fmt.Errorf("states not implemented for synchronous, or passing siteswaps")
	}
	initial := s.initializeState()
	visited, err := s.iterate(initial)
	if err != nil {
		return nil, fmt.Errorf("failed to iterate states: %w", err)
	}
	return visited, nil
}

// MaxPeriod is the maximum number of states for the states iterator.
// limit this as a performance safety measure.
const maxPeriod = 10_000

func (s *MultiHandedSiteswap) iterate(st multiplexState) (visited []multiplexState, err error) {
	visited = make([]multiplexState, 0, 100)
	initialState := slices.Clone(st)
	current := initialState.Clone()
	if initialState.Props() != s.props {
		return nil, fmt.Errorf("invalid initial state: %v", initialState)
	}
	visited = append(visited, initialState)
	i := 0
	for _, b := range s.beats {
		for _, handThrows := range b {
			if i >= maxPeriod {
				return nil, fmt.Errorf("siteswap exceeded maximum period of %d states", maxPeriod)
			}
			// Convert []generalThrow to []Throw
			convertedThrows := make([]Throw, len(handThrows))
			for idx, gt := range handThrows {
				convertedThrows[idx] = Throw(gt)
			}
			newSt, err := current.Transition(convertedThrows...)
			if err != nil {
				return nil, err
			}
			visited = append(visited, newSt.(multiplexState))
			current = newSt.(multiplexState)
			i++
		}
	}
	if !StatesEqual(current, initialState) {
		return nil, fmt.Errorf("siteswap did not return to initial state: %v != %v", current, initialState)
	}
	return visited[:len(visited)-1], nil
}

func (s *MultiHandedSiteswap) initializeState() multiplexState {
	st := make(multiplexState, s.maxHeight)
	thrown := 0
	l := s.Period()
	// go backwards through thea beats until each prop is thrown
	for i := -1; i >= -int(s.maxHeight)-1; i-- {
		b := s.beats[((i%l)+l)%l]
		for _, handThrows := range b {
			for _, throw := range handThrows {
				if throw.Height() <= 0 {
					continue
				}
				t := i + int(throw.Height())
				if t < 0 || t >= len(st) {
					continue
				}
				st[t]++
				thrown++
				if thrown >= s.props {
					return st
				}
			}
		}
	}
	return st
}

func (s *MultiHandedSiteswap) multiplexState() (sts []multiplexState) {
	if s.states == nil {
		states, _ := s.getStates()
		s.states = states
	}
	return append(sts, s.states...)
}

// States returns an all states visited by the siteswap
func (s *MultiHandedSiteswap) States() (sts []State) {
	for _, st := range s.multiplexState() {
		sts = append(sts, State(st))
	}
	return sts
}
