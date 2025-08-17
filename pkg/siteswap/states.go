package siteswap

import (
	"fmt"
	"iter"
	"math"
	"math/bits"
	"math/rand"
	"slices"
	"strings"
)

// State is a "landing schedule" for the objects in a siteswap pattern.
// It describes the state of the props at a given moment in time.
// https://juggle.fandom.com/wiki/State_notation
type State interface {
	// String returns the string representation of the state.
	// The canonical string interpretation is
	// For example, "1020100" represents a state with 4 props.
	// The first "1" represents the first prop, that is currently held and thrown next.
	// In two beats, two props will land and in four beats another prop lands.
	// Note the trailing zeros are not significant.
	fmt.Stringer
	// Transition applies all throws to the current state and returns the new state.
	// The throws all happen at the same time.
	Transition(ts ...Throw) (State, error)
	// Props returns the number of props in the state.
	Props() int
	Normalize() State
	Clone() State

	Sequence[int]
}

// Sequence is a generic interface for a sequence of elements.
type Sequence[T any] interface {
	// Len returns the number of elements in the sequence.
	Len() int
	// Get returns the element at index i.
	Get(i int) T
	// Set sets the element at index i.
	Set(i int, v T) Sequence[T]
}

// TransitionBetween returns the throws needed to transition from one state to another.
// to, _ == from.Transition(TransitionBetween(from, to)...)
// Precondition: from.Props() == to.Props()
func TransitionBetween(from, to State) []Throw {
	ts := make([]Throw, 0)
	c := Sequence[int](to.Clone().Normalize())
	l1, l2 := from.Len(), to.Len()
	// find the longest common suffix of from and prefix of to
	j := 0
	for j < l2 && j < l1 && from.Get(l1-j-1) == to.Get(j) {
		j++
	}
	// we must make k throws to align the two states
	overlap := j
	k := from.Len() - overlap
	for i := 0; i < k; i++ {
		toThrow := from.Get(i)
		if toThrow == 0 {
			ts = append(ts, Height(0))
		} else {
			for toThrow > 0 {
				for c.Get(j) == 0 {
					j++
				}
				// for a multiplex they have to be grouped together though
				ts = append(ts, Height((l1-i)+(j-overlap)))
				c = c.Set(j, c.Get(j)-1)
				toThrow--
			}
		}
	}
	return ts
}

// StatesEqual compares two State instances for equality.
func StatesEqual(a, b State) bool {
	// Fast path: same concrete types
	switch va := a.(type) {
	case vanillaState:
		if vb, ok := b.(vanillaState); ok {
			return va == vb
		}
	case multiplexState:
		if mb, ok := b.(multiplexState); ok {
			return slices.Equal(va.TrimRight(), mb.TrimRight())
		}
	}

	// Different types: normalize and compare
	return a.Normalize().String() == b.Normalize().String()
}

// groundState returns the ground state for a given number of props.
// For example, for 3 props, the ground state is "111".
func groundState(props uint) vanillaState {
	if props == 0 {
		return vanillaState(0)
	}
	return vanillaState(1<<props - 1)
}

// implements State interface
type vanillaState uint

// NewVanillaState creates a new vanillaState from a string representation.
// '1' represents valid occupied positions in a vanilla state,
// '0' represents empty positions.
func NewVanillaState(s string) (State, error) {
	var st vanillaState
	for i, r := range s {
		switch r {
		case '1':
			st = st.setBit(i)
		case '0':
			// do nothing
		default:
			return nil, fmt.Errorf("invalid character %q in vanilla state string %q", r, s)
		}
	}
	return st.Normalize(), nil
}

// setBit sets the prop bit (occupied bit) at position i to 1
func (s vanillaState) setBit(i int) vanillaState {
	return s | (1 << i)
}

// clearBit sets the prop bit (occupied bit) at position i to 0
func (s vanillaState) clearBit(i int) vanillaState {
	return s & ^(1 << i)
}

// isBitSet checks if the throw bit at position i is set
func (s vanillaState) isBitSet(i int) bool {
	return (s & (1 << i)) != 0
}

// shifts the state to the right by one position
func (s vanillaState) shiftRight() vanillaState {
	return s >> 1
}

func (s vanillaState) Get(i int) int {
	if s.isBitSet(i) {
		return 1
	}
	return 0
}

func (s vanillaState) Set(i int, v int) Sequence[int] {
	if v == 0 {
		return s.clearBit(i)
	}
	return s.setBit(i)
}

func (s vanillaState) Len() int {
	// find the index of the most significant bit
	return bits.Len(uint(s))
}

// No normalization is needed since trailing zeros are not significant in vanilla states.
// They are the most significant bits and do not affect the value of the state.
func (s vanillaState) Normalize() State {
	return s
}

// Clone returns a copy of the vanilla state.
func (s vanillaState) Clone() State {
	return s
}

// String returns the string representation of the vanilla state.
// It is the reverse of the binary representation of the state.
// for example state with string "011" is the vanilla state 0b110 (6 in decimal).
// This is because we can extend the string to the right with zeros "011000" and the number is still the same.
func (s vanillaState) String() string {
	bin := fmt.Sprintf("%b", s)
	runes := []rune(bin)
	slices.Reverse(runes)
	return string(runes)
}

func (s vanillaState) Transition(ts ...Throw) (State, error) {
	if len(ts) > 1 {
		return nil, fmt.Errorf("cannot transition vanilla state with multiple throws: %v", ts)
	}
	// treat no throws as a 0 height throw
	var height int
	if len(ts) == 0 {
		height = 0
	} else {
		height = int(ts[0].Height())
	}
	if height == 0 {
		if s.isBitSet(0) {
			return nil, fmt.Errorf("cannot transition vanilla state %s for height %v: head is 1", s, height)
		}
		return s.shiftRight(), nil
	}
	if !s.isBitSet(0) {
		return nil, fmt.Errorf("cannot transition vanilla state %s for height %v: head is 0", s, height)
	}
	if s.isBitSet(height) {
		return nil, fmt.Errorf("cannot transition vanilla state %s for height %v: landing site is occupied", s, height)
	}
	return s.setBit(height).shiftRight(), nil
}

func (s vanillaState) Props() int {
	return bits.OnesCount(uint(s))
}

type stateEdge[S State] struct {
	height Height
	state  S
	// if true, the edge is a reverse edge (previous state)
	// reverse bool
}

// FollowingStates returns the next states that can be reached from the current state
// and the height of the throw that leads to that state.
func (s vanillaState) FollowingStates(maxHeight Height) []stateEdge[vanillaState] {
	following := make([]stateEdge[vanillaState], 0, maxHeight)
	if s.isBitSet(0) {
		for i := 1; i <= int(maxHeight); i++ {
			if s.isBitSet(i) {
				continue
			}
			// mini optimization: no error checking here
			newState := s.setBit(i).shiftRight()
			following = append(following, stateEdge[vanillaState]{Height(i), newState})
		}
	} else {
		return []stateEdge[vanillaState]{{Height(0), s.shiftRight()}}
	}
	if !s.isBitSet(0) {
		following = append(following, stateEdge[vanillaState]{Height(0), s.shiftRight()})
	}
	return following
}

// PreviousStates returns the previous states that can be reached from the current state
// and the height of the throw that leads to the current state.
func (s vanillaState) PreviousStates(maxHeight Height) []stateEdge[vanillaState] {
	following := make([]stateEdge[vanillaState], 0, maxHeight)
	if !s.isBitSet(int(maxHeight - 1)) {
		following = append(following, stateEdge[vanillaState]{Height(0), s << 1})
	} else {
		return []stateEdge[vanillaState]{{maxHeight, ((s ^ (1 << (int(maxHeight) - 1))) << 1) | 1}}
	}
	for i := 0; i < int(maxHeight); i++ {
		if !s.isBitSet(i) {
			continue
		}
		newState := ((s << 1) ^ (1 << (i + 1))) | 1
		following = append(following, stateEdge[vanillaState]{Height(i + 1), newState})
	}
	return following
}

func (s vanillaState) RandomWalk(maxHeight Height) iter.Seq[stateEdge[vanillaState]] {
	v := s
	return func(yield func(stateEdge[vanillaState]) bool) {
		for {
			next := v.FollowingStates(maxHeight)
			if len(next) == 0 {
				break
			}
			choice := next[rand.Intn(len(next))]
			if !yield(choice) {
				break
			}
			v = choice.state
		}
	}
}

// brute force enumeration of all vanilla states with a given number of props
func enumerateStatesBruteForce(props int) iter.Seq[vanillaState] {
	return func(yield func(vanillaState) bool) {
		for v := vanillaState((1 << props) - 1); v < math.MaxUint32; v++ {
			if v.Props() == props {
				if !yield(v) {
					break
				}
			}
		}
	}
}

// enumerateStatesBitwise returns an iterator that yields all numbers with exactly n bits set,
// in ascending order. This is more efficient than the brute force approach.
func enumerateStatesBitwise(n int) iter.Seq[vanillaState] {
	return func(yield func(vanillaState) bool) {
		if n == 0 {
			yield(0)
			return
		}
		// Start with the smallest number with n bits set: 2^n - 1
		// 2^n     10000..
		// 2^n-1   01111..
		x := vanillaState((1 << n) - 1)
		current := x
		for {
			if !yield(current) {
				return
			}
			x = current.nextHigherState()
			// Check for overflow (when we've enumerated all possibilities)
			if x < current {
				break
			}
			current = x
		}
	}
}

// Finds the next higher state with the same number of bits set using Gosper's hack.
func (s vanillaState) nextHigherState() vanillaState {
	rightOne := s & -s
	nextHigherOne := s + rightOne
	rightOnesPattern := s ^ nextHigherOne
	rightOnesPattern = rightOnesPattern / rightOne
	rightOnesPattern >>= 2
	return nextHigherOne | rightOnesPattern
}

// https://stackoverflow.com/questions/18929306/efficient-way-to-find-next-smaller-number-with-same-number-of-1-bits
// func (s vanillaState) reverseGospersHack() vanillaState {
// 	t := s + 1
// 	u  := t ^ s
// 	v := t & s
// 	x := v - (v & -v) / (u + 1)
// 	return x
// }

// EnumerateStates returns an iterator that yields all vanilla states with the given number of props
// and that can be reached with a throws of maximum height `height`.
func EnumerateStates(props int, height Height) iter.Seq[vanillaState] {
	if int(height) < props {
		return func(_ func(vanillaState) bool) {}
	}
	return func(yield func(vanillaState) bool) {
		for state := range enumerateStatesBitwise(props) {
			if state.isBitSet(int(height)) {
				return
			}
			if !yield(state) {
				return
			}
		}
	}
}

func (s vanillaState) entry() (res []Height) {
	n := s.Props()
	c := 0
	offset := 0
	for i := 0; i < s.Len(); i++ {
		isSet := s.isBitSet(i)
		if isSet {
			c++
			if offset > 0 {
				res = append(res, Height(n+offset))
			}
		} else {
			offset++
		}
		if c >= n {
			break
		}
	}
	return
}

// use the "zero-filling" strategy to get the shortest exit sequence
// this leads to small throws
func (s vanillaState) exit() (res []Height) {
	l := s.Len()
	for i := 0; i < l; i++ {
		if s.isBitSet(i) {
			for j := i + 1; j < l; j++ {
				if !s.isBitSet(j) {
					res = append(res, Height(j-i))
					i = j
					break
				}
			}
		} else {
			res = append(res, Height(0))
		}
	}
	return
}

type multiplexState []int

// NewMultiplexState creates a new vanillaState from a string representation.
// '0'-'9' represent how many props are at the current position.
func NewMultiplexState(s string) (State, error) {
	var st multiplexState
	for _, r := range s {
		if r < '0' || r > '9' {
			return nil, fmt.Errorf("invalid character %q in multiplex state string %q", r, s)
		}
		st = append(st, int(r-'0'))
	}
	return st.Normalize(), nil
}

func (st multiplexState) IsGroundState() bool {
	p := st.Props()
	counted := 0
	for _, v := range st {
		if v != 1 {
			return false
		}
		counted++
	}
	return counted == p
}

func (st multiplexState) Clone() State {
	return slices.Clone(st)
}

func (st multiplexState) Get(i int) int {
	return st[i]
}

func (st multiplexState) Set(i int, v int) Sequence[int] {
	st[i] = v
	return st
}

func (st multiplexState) Len() int {
	return len(st)
}

func (st multiplexState) Normalize() State {
	return st.TrimRight()
}

func (st multiplexState) String() string {
	var sb strings.Builder
	for _, v := range st {
		sb.WriteString(Height(v).String())
	}
	return sb.String()
}

// Transition applies all throws to the current multiplex state and returns the new state.
// Note: This implementation does not handle crossing, passing, or multiplex throws.
// For each hand (degree), a separate state would be needed to fully support these features.
func (st multiplexState) Transition(ts ...Throw) (State, error) {
	// ignore zero throws
	ts = slices.DeleteFunc(ts, func(t Throw) bool {
		return t.Height() <= 0
	})
	head := st[0]
	res := make(multiplexState, len(st))
	copy(res, st[1:])
	if len(ts) == 0 {
		if head != 0 {
			return nil, fmt.Errorf("cannot transition multiplex state %s with no throws: head is not 0", st)
		}
		return res, nil
	}
	if len(ts) != head {
		return nil, fmt.Errorf("cannot transition multiplex state %s with throws %v: not enough props at head", st, ts)
	}
	for _, t := range ts {
		height := int(t.Height())
		res[height-1]++
	}
	return res, nil
}

// Props returns the number of props in the state
func (st multiplexState) Props() int {
	return Sum(st)
}

// trim the right side of the state, i.e., remove trailing zeros
func (st multiplexState) TrimRight() multiplexState {
	for len(st) > 0 && st[len(st)-1] == 0 {
		st = st[:len(st)-1]
	}
	return st
}
