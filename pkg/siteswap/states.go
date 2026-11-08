package siteswap

import (
	"fmt"
	"iter"
	"math"
	"math/bits"
	"math/rand"
	"slices"
	"strings"

	"github.com/gottschali/go-juggle/pkg/prelude"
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
	// Props returns the number of props in the state.
	Props() int
	Normalize() State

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

// Adjacent checks if there is a direct transition from state s to other,
// returning the throws it takes.
//
// A transition out of a state with an empty first beat throws nothing, which is
// notated as a 0 throw rather than an empty list of throws.
func Adjacent(s, o State) (ts []Throw, ok bool) {
	if s.Props() != o.Props() {
		return nil, false
	}
	throwNow := s.Get(0)
	for i := range o.Len() {
		var diff int
		if i < s.Len()-1 {
			diff = o.Get(i) - s.Get(i+1)
		} else {
			diff = o.Get(i)
		}
		if diff > 0 {
			// a positive difference is an object landing at beat i+1, so one
			// throw per object: several of them make a multiplex throw
			for range diff {
				ts = append(ts, Height(i+1))
			}
			throwNow -= diff
		} else if diff < 0 {
			return nil, false
		}
	}
	if throwNow == 0 && len(ts) == 0 {
		return []Throw{simpleThrow(0)}, true
	}
	return ts, true
}

// CmpState compares two states for ordering: first by normalized length,
// then position by position. It returns a negative number if a < b,
// zero if they are equal, and a positive number if a > b.
func CmpState(a, b State) int {
	a = a.Normalize()
	b = b.Normalize()
	l1, l2 := a.Len(), b.Len()
	if l1 != l2 {
		return l1 - l2
	}
	for i := range l1 {
		if a.Get(i) != b.Get(i) {
			return a.Get(i) - b.Get(i)
		}
	}
	return 0
}

// TransitionBetween returns the throws needed to transition from one state to another.
// Side effect: the state `to` is modified. Pass a copy if you want to keep it unchanged.
// to, _ == from.Transition(TransitionBetween(from, to)...)
// Precondition: from.Props() == to.Props()
// Note: does not necessarily return the minimal set of throws.
// TODO: broken for multiplex
func TransitionBetween(from, to State) []Throw {
	ts := make([]Throw, 0)
	c := Sequence[int](to.Normalize())
	l1, l2 := from.Len(), to.Len()
	if l1 == l2 && StatesEqual(from, to) {
		// no throws needed
		return ts
	}
	// find the longest common suffix of from and prefix of to
	j := 0
	for j < l2 && j < l1 && from.Get(l1-j-1) == to.Get(j) {
		j++
	}
	// we must make k throws to align the two states
	overlap := j
	k := from.Len() - overlap
	for i := range k {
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
	case VanillaState:
		if vb, ok := b.(VanillaState); ok {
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
func groundState(props uint) VanillaState {
	if props == 0 {
		return VanillaState(0)
	}
	return VanillaState(1<<props - 1)
}

// VanillaState is a state representation for vanilla siteswaps.
// We use the binary interpretation of an integer to represent the state.
// implements State interface
type VanillaState uint64

// NewVanillaState creates a new VanillaState from a string representation.
// '1' represents valid occupied positions in a vanilla state,
// '0' represents empty positions.
func NewVanillaState(s string) (VanillaState, error) {
	var st VanillaState
	for i, r := range s {
		switch r {
		case '1':
			st = st.setBit(i)
		case '0':
			// do nothing
		default:
			return 0, fmt.Errorf("invalid character %q in vanilla state string %q", r, s)
		}
	}
	return st, nil
}

// setBit sets the prop bit (occupied bit) at position i to 1
func (s VanillaState) setBit(i int) VanillaState {
	return s | (1 << i)
}

// clearBit sets the prop bit (occupied bit) at position i to 0
func (s VanillaState) clearBit(i int) VanillaState {
	return s & ^(1 << i)
}

// isBitSet checks if the throw bit at position i is set
func (s VanillaState) isBitSet(i int) bool {
	return (s & (1 << i)) != 0
}

// shifts the state to the right by one position
func (s VanillaState) shiftRight() VanillaState {
	return s >> 1
}

// Get returns the value at index i (0 or 1)
func (s VanillaState) Get(i int) int {
	if s.isBitSet(i) {
		return 1
	}
	return 0
}

// Set sets the value at index i (0 or 1)
func (s VanillaState) Set(i int, v int) Sequence[int] {
	if v == 0 {
		return s.clearBit(i)
	}
	return s.setBit(i)
}

// Len returns the length of the vanilla state.
func (s VanillaState) Len() int {
	// find the index of the most significant bit
	return bits.Len64(uint64(s))
}

// Normalize returns the normalized vanilla state, which is a nop,
// since trailing zeros are not significant in vanilla states.
// They are the most significant bits and do not affect the value of the state.
func (s VanillaState) Normalize() State {
	return s
}

// MarshalJSON encodes the vanilla state as its binary string representation
// (e.g. 6 -> "\"110\"") so the JSON API returns human-readable state strings
// instead of raw integers.
func (s VanillaState) MarshalJSON() ([]byte, error) {
	return []byte(`"` + s.String() + `"`), nil
}

// String returns the string representation of the vanilla state.
// It is the reverse of the binary representation of the state.
// for example state with string "011" is the vanilla state 0b110 (6 in decimal).
// This is because we can extend the string to the right with zeros "011000" and the number is still the same.
func (s VanillaState) String() string {
	bin := fmt.Sprintf("%b", s)
	runes := []rune(bin)
	slices.Reverse(runes)
	return string(runes)
}

// Transition applies all throws to the current vanilla state and returns the new state.
func (s VanillaState) Transition(throw Throw) (State, error) {
	// treat no throws as a 0 height throw
	var height int
	if throw == nil {
		height = 0
	} else {
		height = int(throw.Height())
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

// Props returns the number of props in the state
func (s VanillaState) Props() int {
	return bits.OnesCount64(uint64(s))
}

// Adjacent checks if there is a direct transition from state s to other.
func (s VanillaState) Adjacent(other VanillaState) (Height, bool) {
	//  101010...
	//  010110...
	// 101010  shift
	//  01011
	//^ 00001
	// highest bit at position 5
	n := s.shiftRight()
	if s.isBitSet(0) {
		return Height((n ^ other).Len()), true
	}
	if n == other {
		return 0, true
	}
	return 0, false
}

// FollowingStates returns the next states that can be reached from the current state
// and the height of the throw that leads to that state.
func (s VanillaState) FollowingStates(maxHeight Height) ([]VanillaState, []Height) {
	following := make([]VanillaState, 0, maxHeight)
	heights := make([]Height, 0, maxHeight)
	if s.isBitSet(0) {
		for i := 1; i <= int(maxHeight); i++ {
			if s.isBitSet(i) {
				continue
			}
			// mini optimization: no error checking here
			newState := s.setBit(i).shiftRight()
			following = append(following, newState)
			heights = append(heights, Height(i))
		}
	} else {
		// zero throw
		return []VanillaState{s.shiftRight()}, []Height{0}
	}
	if !s.isBitSet(0) {
		following = append(following, s.shiftRight())
		heights = append(heights, 0)
	}
	return following, heights
}

// PreviousStates returns the previous states that can be reached from the current state
// and the height of the throw that leads to the current state.
func (s VanillaState) PreviousStates(maxHeight Height) ([]VanillaState, []Height) {
	following := make([]VanillaState, 0, maxHeight)
	heights := make([]Height, 0, maxHeight)
	if !s.isBitSet(int(maxHeight - 1)) {
		following = append(following, s<<1)
		heights = append(heights, 0)
	} else {
		return []VanillaState{((s ^ (1 << (int(maxHeight) - 1))) << 1) | 1}, []Height{maxHeight}
	}
	for i := 0; i < int(maxHeight); i++ {
		if !s.isBitSet(i) {
			continue
		}
		newState := ((s << 1) ^ (1 << (i + 1))) | 1
		following = append(following, newState)
		heights = append(heights, Height(i+1))
	}
	return following, heights
}

// VanillaTuple combines a throw height and the resulting/outgoing state depending on context.
type VanillaTuple struct {
	Height Height
	State  VanillaState
}

// RandomWalk returns a random walk iterator over the states reachable from the current state.
func (s VanillaState) RandomWalk(maxHeight Height) iter.Seq[VanillaTuple] {
	v := s
	return func(yield func(VanillaTuple) bool) {
		for {
			states, heights := v.FollowingStates(maxHeight)
			if len(states) == 0 {
				break
			}
			i := rand.Intn(len(states))
			state := states[i]
			if !yield(VanillaTuple{heights[i], state}) {
				break
			}
			v = state
		}
	}
}

// brute force enumeration of all vanilla states with a given number of props
func enumerateStatesBruteForce(props int) iter.Seq[VanillaState] {
	return func(yield func(VanillaState) bool) {
		for v := VanillaState((1 << props) - 1); v < math.MaxUint32; v++ {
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
func enumerateStatesBitwise(n int) iter.Seq[VanillaState] {
	return func(yield func(VanillaState) bool) {
		if n == 0 {
			yield(0)
			return
		}
		// Start with the smallest number with n bits set: 2^n - 1
		// 2^n     10000..
		// 2^n-1   01111..
		x := VanillaState((1 << n) - 1)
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
func (s VanillaState) nextHigherState() VanillaState {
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
func EnumerateStates(props int, height Height) iter.Seq[VanillaState] {
	if int(height) < props {
		return func(_ func(VanillaState) bool) {}
	}
	return func(yield func(VanillaState) bool) {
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

func (s VanillaState) entry() (res []Height) {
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

// exit is the shortest throw sequence from the state to the ground state.
// With k the fewest throws that can get there (every prop still in the air
// after k beats lands where ground has one), each prop caught in the first
// k beats goes to the earliest beat from k on that ground fills and no prop
// in the air does, and an empty beat throws a 0.
func (s VanillaState) exit() (res []Height) {
	n := s.Props()
	ground := groundState(uint(n))
	k := 0
	for (s>>k)&^ground != 0 {
		k++
	}
	var holes []int
	for b := k; b < k+n; b++ {
		if !s.isBitSet(b) {
			holes = append(holes, b)
		}
	}
	for t := range k {
		if s.isBitSet(t) {
			res = append(res, Height(holes[0]-t))
			holes = holes[1:]
		} else {
			res = append(res, 0)
		}
	}
	return res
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

func (st multiplexState) InBase(base int) (n int) {
	multiplier := 1
	for i := range st.TrimRight() {
		n += st[len(st)-1-i] * multiplier
		multiplier *= base
	}
	return n
}

func (st multiplexState) Clone() multiplexState {
	return slices.Clone(st)
}

func (st multiplexState) Get(i int) int {
	if i >= len(st) {
		return 0
	}
	return st[i]
}

func (st multiplexState) Set(i int, v int) Sequence[int] {
	st[i] = v
	return st
}

func (st multiplexState) SafeSet(i int, v int) multiplexState {
	if i >= len(st) {
		newSt := make(multiplexState, i+1)
		copy(newSt, st)
		st = newSt
	}
	st[i] = v
	return st
}

func (st multiplexState) Len() int {
	return len(st)
}

func (st multiplexState) Shift() multiplexState {
	if len(st) > 0 {
		return st[1:]
	}
	return st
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

// MarshalJSON encodes the multiplex state as its string representation
// (e.g. [3,3] -> "\"33\"") so the JSON API returns human-readable state strings
// like VanillaState, instead of a raw int array.
func (st multiplexState) MarshalJSON() ([]byte, error) {
	return []byte(`"` + st.String() + `"`), nil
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
	return prelude.Sum(st)
}

// trim the right side of the state, i.e., remove trailing zeros
func (st multiplexState) TrimRight() multiplexState {
	for len(st) > 0 && st[len(st)-1] == 0 {
		st = st[:len(st)-1]
	}
	return st
}

// FollowingStates returns the next states that can be reached from the current state
// and the height of the throw that leads to that state.
func (st multiplexState) FollowingStates(maxHeight Height, multiplex uint) []multiplexState {
	following := make([]multiplexState, 0, maxHeight)
	head := st.Get(0)
	// Shift() returns st[1:], which aliases the receiver's backing array.
	// gen() mutates newState in place via SafeSet, so we must work on a
	// private copy or we corrupt the source state (e.g. "21" -> "22").
	newState := st.Shift().Clone()
	if head == 0 {
		// zero throw
		following = append(following, newState.TrimRight())
		return following
	}
	// Distribute the `head` throws over the heights 1..maxHeight. The throws
	// are indistinguishable, so we enumerate combinations with repetition
	// (each multiset of throw heights exactly once), never exceeding the
	// multiplex limit at any height. Treating throws as indistinguishable is
	// what collapses the many prop-identity variants down to a single
	// canonical transition between two states.
	h := int(maxHeight)
	var gen func(start, remain int)
	gen = func(start, remain int) {
		if remain <= 0 {
			// Trim so states differing only by trailing zeros (introduced
			// when SafeSet grows the slice) are treated as the same node.
			following = append(following, newState.Clone().TrimRight())
			return
		}
		// Assign the next throw to height start..h, allowing repeats by
		// recursing on the same index rather than skipping ahead.
		for j := start; j < h; j++ {
			v := newState.Get(j)
			if multiplex > 0 && v+1 > int(multiplex) {
				continue
			}
			newState = newState.SafeSet(j, v+1)
			gen(j, remain-1)
			newState = newState.SafeSet(j, v)
		}
	}
	gen(0, head)
	return following
}
