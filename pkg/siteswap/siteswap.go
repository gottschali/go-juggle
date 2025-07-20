// Package siteswap provides functionality related to juggling siteswaps.
// It includes methods for parsing, validating, and manipulating siteswap strings.
package siteswap

import (
	"fmt"
	"iter"
	"slices"
	"strings"

	"log"
)

// maybe we later use an interface for different types of siteswaps

// MaxThrowHeight is the maximum height of a throw in a siteswap pattern.
// Throws can be represented by digits 0-9, lowercase letters a-o (10-24)
const MaxThrowHeight = 24

// Height represents a single Height in a siteswap pattern.
// invariant: 0 <= t <= MaxThrowHeight
type Height uint

func (t Height) String() string {
	switch {
	case t < 10:
		return fmt.Sprintf("%d", t)
	case 10 <= t && t <= MaxThrowHeight:
		return fmt.Sprintf("%c", 'a'+(t-10))
	default:
		log.Printf("invalid throw: %d", t)
		return "#"
	}
}

// Throw represents a single throw in a siteswap pattern.
type Throw struct {
	// the height/duration of the throw
	height Height
	// source is the manipulator that threw the prop
	source manipulator
	// target is the manipulator that the throw is intended for
	target manipulator
	// when the throw is made, modulo the period of the siteswap
	beat int
	// prop is the index of the prop
	// TODO prop    int
	crossed bool
	passed  bool
}

// manipulator abstracts an entity that can throw props in a siteswap pattern.
// This could be a juggler, a hand or some other limb of a juggler, or maybe the floor.
// we still call the indices juggler and hand, but they are not necessarily the same as in the siteswap.
type manipulator struct {
	// juggler is the index of the juggler
	juggler int
	// hand is the index of the hand
	hand int
}

// X makes the throw crossing
func (t *Throw) X() {
	t.crossed = true
	t.target.hand = (t.source.hand + 1) % 2
}

// P makes the throw passing
func (t *Throw) P() {
	// TODO probably need (% jugglers) once it is known how many there are
	// into which Hand?
	t.passed = true
	t.target.juggler = t.source.juggler + 1
}

func (t Throw) String() string {
	var sb strings.Builder
	sb.WriteString(t.height.String())
	if t.crossed {
		sb.WriteString("x")
	}
	if t.passed {
		sb.WriteString("p")
	}
	return sb.String()
}

// Throws represents a collection of throws at a beat in a siteswap pattern.
type throws []Throw

type handThrows []throws

// Siteswap is the common interface of a siteswap juggling pattern.
// It abstracts over implementations that may be specific for multihanded (async, passing) or multiplexes.
type Siteswap interface {
	fmt.Stringer
	// Len returns the number of beats in the siteswap.
	Len() int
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
	// TODO Excited() bool
	// Prime returns true iff the siteswap is prime
	// Each state is visited only once in the siteswap.
	// There are no loops in the state graph.
	// TODO Prime() bool

	States() iter.Seq[State]
	Valid() error
}

// OldSiteswap represents a simple siteswap pattern.
type OldSiteswap struct {
	// Add fields as necessary to represent a siteswap
	beats []handThrows
	// true iff the siteswap contains multiplex throws
	flags siteswapFlags
	// number of jugglers in the siteswap
	jugglers int
	// number of props in the siteswap
	props int
	// highest throw in the siteswap
	highestThrow Height
	states       []State
	jugglerHands []int
	totalHeight  int
}

// Len returns the number of beats in the siteswap.
func (s *OldSiteswap) Len() int {
	return len(s.beats)
}

// Jugglers returns the number of jugglers in the siteswap.
func (s *OldSiteswap) Jugglers() int {
	return s.jugglers
}

// Props returns the number of props in the siteswap.
func (s *OldSiteswap) Props() int {
	return s.props
}

// Height returns the highest throw in the siteswap.
func (s *OldSiteswap) Height() Height {
	return s.highestThrow
}

// Period returns the period of the siteswap.
func (s *OldSiteswap) Period() int {
	return len(s.states)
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
func (s *OldSiteswap) fromParser(p parser) error {
	// initialize [][]throws   beat, hand
	// hands of multiple jugglers come after each other
	// throws of hand i of juggler j are at ts[beat][prefixSum(p.hands)[j] + i]
	// not really ideal structure but likely to be changed
	numJugglers := p.juggler
	s.jugglers = numJugglers
	s.flags = p.flags
	s.beats = make([]handThrows, p.numBeats)
	s.jugglerHands = append([]int(nil), p.hands...)
	ps := prefixSum(s.jugglerHands)
	totalHands := ps[numJugglers]
	for i := range p.numBeats {
		s.beats[i] = make([]throws, totalHands)
		for h := range totalHands {
			s.beats[i][h] = make([]Throw, 0)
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
	if heightAccum%(totalHands*s.Len()) == 0 {
		s.props = heightAccum / (totalHands * s.Len())
	}
	return nil
}

func (s *OldSiteswap) byJuggler() [][]handThrows {
	result := make([][]handThrows, s.Jugglers())
	// initialize result for every juggler to the same slice structure as s.beats
	for j := range result {
		result[j] = make([]handThrows, len(s.beats))
		for i := range result[j] {
			result[j][i] = make([]throws, len(s.beats[i]))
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

func (s OldSiteswap) String() string {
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
func (s *OldSiteswap) Valid() error {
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
	if s.totalHeight%(totalHands*s.Len()) != 0 {
		avg := float64(s.totalHeight) / float64(totalHands*s.Len())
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
		s.states = []State{}
	}
	return nil
}

func (s *OldSiteswap) getStates() ([]State, error) {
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

func (s *OldSiteswap) iterate(st State) (visited []State, err error) {
	visited = make([]State, 0, 100)
	initialState := st.Clone()
	current := initialState.Clone()
	if initialState.Props() != s.Props() {
		return nil, fmt.Errorf("invalid initial state: %v", initialState)
	}
	visited = append(visited, initialState)
	for i := 0; i < maxPeriod; i++ {
		for _, b := range s.beats {
			for _, handThrows := range b {
				newSt, err := current.Transition(handThrows...)
				if err != nil {
					return nil, err
				}
				alreadVisited := slices.ContainsFunc(visited, func(v State) bool {
					return v.Equal(newSt)
				})
				if !alreadVisited {
					visited = append(visited, newSt)
				}
				current = newSt
			}
		}
		if current.Equal(initialState) {
			break
		}
	}
	return visited, nil
}

func (s *OldSiteswap) initializeState() State {
	st := make(multiplexState, s.Height())
	thrown := 0
	l := s.Len()
	// go backwards through thea beats until each prop is thrown
	for i := -1; i >= -int(s.Height())-1; i-- {
		b := s.beats[((i%l)+l)%l]
		for _, handThrows := range b {
			for _, throw := range handThrows {
				if throw.height <= 0 {
					continue
				}
				t := i + int(throw.height)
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

// States returns an iterator for all states visited by the siteswap
func (s *OldSiteswap) States() iter.Seq[State] {
	if s.states == nil {
		states, _ := s.getStates()
		s.states = states
	}
	return func(yield func(State) bool) {
		for _, st := range s.states {
			if !yield(st) {
				return
			}
		}
	}
}
