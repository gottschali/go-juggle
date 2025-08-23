// Package siteswap provides functionality related to juggling siteswaps.
// It includes methods for parsing, validating, and manipulating siteswap strings.
package siteswap

import (
	"fmt"
	"slices"
	"strings"

	"log"
)

// Siteswap is the common interface of a siteswap juggling pattern.
// It abstracts over implementations that may be specific for multihanded (async, passing) or multiplexes.
type Siteswap interface {
	fmt.Stringer
	// Jugglers returns the number of jugglers in the siteswap.
	Jugglers() int
	// Props returns the number of props in the siteswap.
	Props() int
	// Height returns the highest throw in the siteswap.
	Height() Height
	// Period returns the period of the siteswap.
	// after how many beats the pattern repeats
	// The difference to the ExtendedPeriod is that the period treats each prop as being indistinguishable.
	// Think of them having the same color.
	Period() int
	// ExtendedPeriod returns the extended period of the siteswap.
	// The difference to Period is that ExtendedPeriod treats each prop as unique.
	// Think of them having different colors.
	// TODO ExtendedPeriod() int
	// String returns a normalized string representation of the siteswap.
	// TODO define what normalized means

	// Excited returns true iff the siteswap is excited
	// The ground state is not visited by the siteswap.
	// To start this pattern, you have to throw an entry sequence.
	Excited() bool

	// Prime returns true iff the siteswap is prime
	// Each state is visited only once in the siteswap.
	// There are no loops in the state graph.
	// A pattern that has the same state on more than one beat is called a composite siteswap.
	Prime() bool
	// maybe add a method that returns the composite siteswaps

	States() []State
	Valid() error
}

// oldSiteswap represents a siteswap pattern.
// TODO refactor this to a general siteswap implementation suitable for multi-handed patterns.

type oldSiteswap struct {
	// Add fields as necessary to represent a siteswap
	beats [][][]generalThrow
	// true iff the siteswap contains multiplex throws
	flags siteswapFlags
	// number of jugglers in the siteswap
	jugglers int
	// number of props in the siteswap
	props int
	// highest throw in the siteswap
	highestThrow Height
	states       []multiplexState
	jugglerHands []int
	totalHeight  int
}

func (s *oldSiteswap) Jugglers() int {
	return s.jugglers
}

func (s *oldSiteswap) Props() int {
	return s.props
}

func (s *oldSiteswap) Height() Height {
	return s.highestThrow
}

func (s *oldSiteswap) Period() int {
	// return len(s.states)
	return len(s.beats)
}

func (s *oldSiteswap) Excited() bool {
	// i'm not sure if the concept of excited applies to multiplex siteswaps
	if s.flags.multiplex {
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

func (s *oldSiteswap) Prime() bool {
	// TODO implement
	return false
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
func (s *oldSiteswap) fromParser(p parser) error {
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
		if t.height > s.highestThrow {
			s.highestThrow = t.height
		}
		heightAccum += int(t.height)
	}
	// TODO(passing)
	s.totalHeight = heightAccum
	if heightAccum%(totalHands*s.Period()) == 0 {
		s.props = heightAccum / (totalHands * s.Period())
	}
	return nil
}

func (s *oldSiteswap) byJuggler() [][][][]generalThrow {
	result := make([][][][]generalThrow, s.Jugglers())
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

func (s oldSiteswap) String() string {
	var sb strings.Builder
	if s.flags.passing {
		sb.WriteString("<")
	}
	byJugglers := s.byJuggler()
	for juggler, beats := range byJugglers {
		for _, beat := range beats {
			if s.flags.sync {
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
			if s.flags.sync {
				sb.WriteString(")")
			}
		}
		if s.flags.passing && juggler < len(byJugglers)-1 {
			sb.WriteString("|")
		}
	}
	if s.flags.passing {
		sb.WriteString(">")
	}
	if s.flags.asterisk {
		sb.WriteString("*")
	}
	return sb.String()
}

// New creates a new Siteswap instance from a string representation.
func New(notation string) (Siteswap, error) {
	s, err := parse(notation)
	if err != nil {
		return nil, err
	}
	if err := s.Valid(); err != nil {
		return nil, fmt.Errorf("invalid siteswap: %w", err)
	}
	return s, nil
}

// Valid returns nil if the siteswap is valid.
// Otherwise it returns an error containing the reason why.
func (s *oldSiteswap) Valid() error {
	// - check if 'p' is only used for passes
	// - TODO check if 'x' modifier is used correctly
	// - check number of balls
	// - TODO check if the pattern is valid
	// - TODO(passing)
	// 	 - average tests can fail for passing siteswaps without passes, e.g., <(4,4)|3>
	//   - so also number of props is wrong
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
				if throw.passed && !s.flags.passing {
					return fmt.Errorf("throw is passed but siteswap is not passing: %s", throw)
				}
			}
		}
	}
	if s.flags.passing && s.jugglers < 2 {
		return fmt.Errorf("passing siteswap requires at least 2 jugglers, got %d", s.jugglers)
	}
	if !s.flags.passing && s.jugglers > 1 {
		return fmt.Errorf("non-passing siteswap cannot have more than 1 juggler, got %d", s.jugglers)
	}
	totalHands := 0
	for juggler, highestHandIdx := range s.jugglerHands {
		if highestHandIdx < 0 {
			return fmt.Errorf("juggler %d has no hands", juggler)
		}
		totalHands += highestHandIdx
	}
	// TODO(passing)
	if s.totalHeight%(totalHands*s.Period()) != 0 {
		avg := float64(s.totalHeight) / float64(totalHands*s.Period())
		return fmt.Errorf("invalid siteswap: average test failed %f", avg)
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

func (s *oldSiteswap) getStates() ([]multiplexState, error) {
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

func (s *oldSiteswap) iterate(st multiplexState) (visited []multiplexState, err error) {
	visited = make([]multiplexState, 0, 100)
	initialState := slices.Clone(st)
	current := initialState.Clone()
	if initialState.Props() != s.Props() {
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

func (s *oldSiteswap) initializeState() multiplexState {
	st := make(multiplexState, s.Height())
	thrown := 0
	l := s.Period()
	// go backwards through thea beats until each prop is thrown
	for i := -1; i >= -int(s.Height())-1; i-- {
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
				if thrown >= s.Props() {
					return st
				}
			}
		}
	}
	return st
}

// States returns an all states visited by the siteswap
func (s *oldSiteswap) MStates() (sts []multiplexState) {
	if s.states == nil {
		states, _ := s.getStates()
		s.states = states
	}
	return append(sts, s.states...)
}

// States returns an all states visited by the siteswap
func (s *oldSiteswap) States() (sts []State) {
	for _, st := range s.MStates() {
		sts = append(sts, State(st))
	}
	return sts
}

// Normalize returns a normalized version of the siteswap.
func Normalize(s Siteswap) Siteswap {
	switch v := s.(type) {
	case *VanillaSiteswap:
		return v.normalizeRotation()
	}

	return s
}

// Entry returns an entry sequence for the siteswap.
func Entry(s Siteswap) (r []Throw) {
	switch v := s.(type) {
	case *VanillaSiteswap:
		for _, h := range v.Entry() {
			r = append(r, Throw(h))
		}
	}
	return r
}

// Exit returns an exit sequence for the siteswap.
func Exit(s Siteswap) (r []Throw) {
	switch v := s.(type) {
	case *VanillaSiteswap:
		for _, h := range v.Exit() {
			r = append(r, Throw(h))
		}
	}
	return r
}

// Composition returns a normalized version of the siteswap.
func Composition(s Siteswap) (r []Siteswap) {
	switch v := s.(type) {
	case *VanillaSiteswap:
		return v.Composition()
	}
	return r
}

// Orbits returns a slice of siteswaps that are orbits of the given siteswap.
func Orbits(s Siteswap) (r [][]Throw, ss []Siteswap) {
	switch v := s.(type) {
	case *VanillaSiteswap:
		orbits, siteswaps := v.Orbits()
		for i := 0; i < len(orbits); i++ {
			orbit := orbits[i]
			siteswap := siteswaps[i]
			ss = append(ss, siteswap)
			t := []Throw{}
			for _, h := range orbit {
				t = append(t, Throw(h))
			}
			r = append(r, t)
		}
		return
	}
	return
}
