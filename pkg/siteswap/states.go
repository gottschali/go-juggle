package siteswap

import (
	"fmt"
	"slices"
	"strings"
)

// State represents a state in the siteswap system.
type State interface {
	fmt.Stringer
	Equal(other State) bool
	Transition(ts ...Throw) (State, error)
	Clone() State
	Props() int
	Normalize() State
}

// implements State interface
type vanillaState int

// TODO maybe set/get helper functions for vanillaState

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

func (s vanillaState) Normalize() State {
	return s
}

func (s vanillaState) String() string {
	bin := fmt.Sprintf("%b", s)
	runes := []rune(bin)
	slices.Reverse(runes)
	return string(runes)
}

func (s vanillaState) Transition(ts ...Throw) (State, error) {
	if len(ts) == 0 {
		return s, nil
	}
	if len(ts) > 1 {
		return nil, fmt.Errorf("cannot transition vanilla state with multiple throws: %v", ts)
	}
	t := ts[0]
	if t.height <= 0 {
		return nil, fmt.Errorf("cannot transition vanilla state with non-positive throw height: %d", t.height)
	}
	return vanillaState((int(s) + 1<<t.height) >> 1), nil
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
