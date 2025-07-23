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
	Equal(other State) bool
	// Transition applies all throws to the current state and returns the new state.
	// The throws all happen at the same time.
	Transition(ts ...Throw) (State, error)
	Clone() State
	// Props returns the number of props in the state.
	Props() int
	Normalize() State
}

// GroundState returns the ground state for a given number of props.
// For example, for 3 props, the ground state is "111".
func GroundState(props uint) State {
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
			st = st.set(i)
		case '0':
			// do nothing
		default:
			return nil, fmt.Errorf("invalid character %q in vanilla state string %q", r, s)
		}
	}
	return st.Normalize(), nil
}

// set sets the prop bit (occupied bit) at position i to 1
func (s vanillaState) set(i int) vanillaState {
	return s | (1 << i)
}

// test checks if the throw bit at position i is set
func (s vanillaState) test(i int) bool {
	return (s & (1 << i)) != 0
}

// shifts the state to the right by one position
func (s vanillaState) shift() vanillaState {
	return s >> 1
}

func (s vanillaState) Equal(other State) bool {
	switch o := other.(type) {
	case vanillaState:
		return s == o
	default:
		// TODO: im not a fan of this string comparison
		// maybe we can just implement an Equal method for all States instead of including it in the interface?
		return o.Normalize().String() == s.String()
	}
}

func (s vanillaState) Clone() State {
	return s
}

// No normalization is needed since trailing zeros are not significant in vanilla states.
// They are the most significant bits and do not affect the value of the state.
func (s vanillaState) Normalize() State {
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
		height = int(ts[0].height)
	}
	if height == 0 {
		if s.test(0) {
			return nil, fmt.Errorf("cannot transition vanilla state %s for height %v: head is 1", s, height)
		}
		return s.shift(), nil
	}
	if !s.test(0) {
		return nil, fmt.Errorf("cannot transition vanilla state %s for height %v: head is 0", s, height)
	}
	if s.test(height) {
		return nil, fmt.Errorf("cannot transition vanilla state %s for height %v: landing site is occupied", s, height)
	}
	return s.set(height).shift(), nil
}

func (s vanillaState) Props() int {
	return bits.OnesCount(uint(s))
}

type followingState[S State] struct {
	height Height
	state  S
}

// FollowingState returns the next states that can be reached from the current state
// and the height of the throw that leads to that state.
func (s vanillaState) FollowingState(maxHeight Height) []followingState[vanillaState] {
	following := make([]followingState[vanillaState], 0, maxHeight)
	if s.test(0) {
		for i := 1; i <= int(maxHeight); i++ {
			if s.test(i) {
				continue
			}
			// mini optimization: no error checking here
			newState := s.set(i).shift()
			following = append(following, followingState[vanillaState]{Height(i), newState})
		}
	} else {
		return []followingState[vanillaState]{{Height(0), s.shift()}}
	}
	if !s.test(0) {
		following = append(following, followingState[vanillaState]{Height(0), s.shift()})
	}
	return following
}

func (s vanillaState) RandomWalk(maxHeight Height) iter.Seq[followingState[vanillaState]] {
	v := s
	return func(yield func(followingState[vanillaState]) bool) {
		for {
			next := v.FollowingState(maxHeight)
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
		for v := vanillaState((1 << props) - 1); v < math.MaxUint; v++ {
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
			x = current.gospersHack()
			// Check for overflow (when we've enumerated all possibilities)
			if x < current {
				break
			}
			current = x
		}
	}
}

func (s vanillaState) gospersHack() vanillaState {
	// Gosper's hack to find the next number with the same number of bits set
	// This is used in enumerateStatesBitwise
	rightOne := s & -s
	nextHigherOne := s + rightOne
	rightOnesPattern := s ^ nextHigherOne
	rightOnesPattern = rightOnesPattern / rightOne
	rightOnesPattern >>= 2
	return nextHigherOne | rightOnesPattern
}

// Next is an iterator that yields the next states using the same number of props.
func (s vanillaState) Next(yield func(vanillaState) bool) {
	current := s
	for {
		n := current.gospersHack()
		if ok := yield(n); !ok {
			return
		}
		// Check for overflow (when we've enumerated all possibilities)
		if n < s {
			return
		}
		current = n
	}
}

// Enumerate returns an iterator that yields all vanilla states with the given number of props
// and that can be reached with a throws of maximum height `height`.
func Enumerate(props int, height Height) iter.Seq[vanillaState] {
	if int(height) < props {
		return func(_ func(vanillaState) bool) {}
	}
	return func(yield func(vanillaState) bool) {
		for state := range enumerateStatesBitwise(props) {
			if state.test(int(height) + 1) {
				return
			}
			if !yield(state) {
				return
			}
		}
	}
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

func (st multiplexState) Equal(otherState State) bool {
	switch other := otherState.(type) {
	case multiplexState:
		return slices.Equal(st.TrimRight(), other.TrimRight())
	default:
		return otherState.Normalize().String() == st.Normalize().String()
	}
}

func (st multiplexState) Clone() State {
	return slices.Clone(st)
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
		return t.height <= 0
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
		height := int(t.height)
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
