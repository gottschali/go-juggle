package siteswap

import (
	"fmt"
	"slices"
	"strings"
)

// State represents a state in the siteswap system.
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

// implements State interface
type vanillaState int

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
	return st, nil
}

// set sets the throw bit at position i to 1
func (s vanillaState) set(i int) vanillaState {
	return s | (1 << i)
}

// test checks if the throw bit at position i is set
func (s vanillaState) test(i int) bool {
	return (s&(1<<i))>>i == 1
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
		return o.Normalize().String() == s.Normalize().String()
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
	// TODO use a more efficient way to count bits
	sum := 0
	for i := 0; i < 64; i++ {
		if (s>>i)&1 == 1 {
			sum++
		}
	}
	return sum
}

type multiplexState []int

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

func (st multiplexState) Transition(ts ...Throw) (State, error) {
	// TODO this does not handle crossing and passing and multiplex throws
	// need for each hand (degree) a separate state
	head := st[0]
	ts = slices.DeleteFunc(ts, func(t Throw) bool {
		return t.height <= 0
	})
	if head != len(ts) {
		return nil, fmt.Errorf("cannot transition state %s with throws %v: head is not 1", st, ts)
	}
	res := make(multiplexState, len(st))
	copy(res, st[1:])
	for _, t := range ts {
		res[t.height-1]++
	}
	return res, nil
}

// Props returns the number of props in the state
func (st multiplexState) Props() (p int) {
	return Sum(st)
}

// MaxPeriod is the maximum period of the siteswap states iterator.
const maxPeriod = 1000

// trim the right side of the state, i.e., remove trailing zeros
func (st multiplexState) TrimRight() multiplexState {
	for len(st) > 0 && st[len(st)-1] == 0 {
		st = st[:len(st)-1]
	}
	return st
}
