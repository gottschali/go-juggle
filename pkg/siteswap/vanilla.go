package siteswap

import (
	"cmp"
	"fmt"
	"iter"
	"math"
	"slices"
	"strings"

	"log"
)

// VanillaSiteswap is a simple siteswap (single-handed, no multiplex, no passing).
type VanillaSiteswap struct {
	// there is exactly one throw per beat
	// everything could be done by a single hand
	// we can drop any throw related information
	heights []Height
	props   int
	states  []VanillaState
}

// Dump implements [dumper]
func (s *VanillaSiteswap) Dump() *Siteswap {
	var entry []Throw
	for _, t := range s.Entry() {
		entry = append(entry, Throw(t))
	}
	var exit []Throw
	for _, t := range s.Exit() {
		exit = append(exit, Throw(t))
	}
	var composition []string
	for _, c := range s.Composition() {
		composition = append(composition, c.String())
	}
	var orbits []string
	orbitThrows, fullOrbits := s.Orbits()
	for _, t := range orbitThrows {
		orbits = append(orbits, JoinStringer(t, ""))
	}
	sn := s.Normalize()
	return &Siteswap{
		Flags:         vanillaFlags,
		Notation:      s.String(),
		Name:          s.Name(),
		Valid:         s.Validate() == nil,
		Error:         "",
		Props:         s.Props(),
		Jugglers:      s.Jugglers(),
		Period:        s.Period(),
		MaxHeight:     s.Height(),
		IsPrime:       s.Prime(),
		IsExcited:     s.Excited(),
		IsSingleOrbit: s.IsSingleOrbit(),
		IsSeparated:   s.IsSeparated(),
		IsScramblable: s.Scramblable(),
		States:        s.States(),
		Normalized:    sn.String(),
		Entry:         entry,
		Exit:          exit,
		Composition:   composition,
		Orbits:        orbits,
		FullOrbits:    fullOrbits,
		Difficulty:    s.Difficulty(),
		Multiplex:     1,
		Inverse:       s.Inverse().String(),
	}
}

// IsSingleOrbit reports whether the siteswap is a monorb: all beats lie on a
// single orbit, i.e. the landing permutation i -> (i + h_i) mod period is one
// cycle. A zero throw is a fixed point, so patterns with zeros (other than the
// trivial period 1) are never single-orbit.
func (s *VanillaSiteswap) IsSingleOrbit() bool {
	n := s.Period()
	if n == 0 {
		return false
	}
	seen := make([]bool, n)
	i, count := 0, 0
	for !seen[i] {
		seen[i] = true
		count++
		i = (i + int(s.heights[i])) % n
	}
	return count == n
}

// IsSeparated reports whether every prop travels on its own orbit: each cycle
// of the landing permutation carries exactly one ball (so the number of
// ball-carrying orbits equals the number of props). It is the opposite extreme
// from a monorb. Empty beats (zero throws) form zero-ball cycles and are
// ignored. A cycle carrying two or more balls means props share an orbit.
func (s *VanillaSiteswap) IsSeparated() bool {
	n := s.Period()
	if n == 0 {
		return false
	}
	seen := make([]bool, n)
	orbits := 0
	for i := range n {
		if seen[i] {
			continue
		}
		sum := 0
		for j := i; !seen[j]; j = (j + int(s.heights[j])) % n {
			seen[j] = true
			sum += int(s.heights[j])
		}
		switch balls := sum / n; balls {
		case 0:
			// empty beat cycle, carries no prop
		case 1:
			orbits++
		default:
			return false // a cycle carries multiple props
		}
	}
	return orbits == s.Props()
}

// String returns a string representation of the siteswap.
func (s *VanillaSiteswap) String() string {
	sb := &strings.Builder{}
	for _, h := range s.heights {
		sb.WriteString(h.String())
	}
	return sb.String()
}

// Height returns the maximum height of the siteswap.
func (s *VanillaSiteswap) Height() Height {
	return slices.Max(s.heights)
}

// Jugglers returns the number of jugglers in the siteswap, which is always 1 for a vanilla siteswap.
func (s *VanillaSiteswap) Jugglers() int {
	return 1
}

// Props returns the number of props in the siteswap, which is the average height of the throws.
func (s *VanillaSiteswap) Props() int {
	return s.props
}

// Period returns the period of the siteswap, which is the number of unique states.
// if normalized then Period() = Len()
func (s *VanillaSiteswap) Period() int {
	// return len(s.states)
	return len(s.heights)
}

// Excited returns true if the siteswap is excited
func (s *VanillaSiteswap) Excited() bool {
	gs := groundState(uint(s.props))
	for _, st := range s.States() {
		if st == gs {
			return false
		}
	}
	return true
}

// Prime returns true if the siteswap is prime, meaning it has no duplicate states.
func (s *VanillaSiteswap) Prime() bool {
	visited := make(map[State]struct{}, s.Period())
	for _, st := range s.States() {
		if _, ok := visited[st]; ok {
			// found a duplicate state, not prime
			return false
		}
		visited[st] = struct{}{}
	}
	return true
}

// VStates returns all vanilla states of the siteswap, in order of appearance.
func (s *VanillaSiteswap) VStates() (sts []VanillaState) {
	return append(sts, s.states...)
}

// States returns all the states of the siteswap, in order of appearance.
func (s *VanillaSiteswap) States() []State {
	var states []State
	for _, st := range s.VStates() {
		states = append(states, State(st))
	}
	return states
}

func (s *VanillaSiteswap) vanillaStates() iter.Seq[VanillaState] {
	if len(s.states) == 0 {
		initialState := s.initializeState()
		states, _ := s.iterate(initialState)
		s.states = states
	}
	return func(yield func(VanillaState) bool) {
		for _, st := range s.states {
			if !yield(st) {
				return
			}
		}
	}
}

// minimal common initialization
func (s *VanillaSiteswap) init() {
	if s.Period() > 0 {
		heightsSum := int(Sum(s.heights))
		s.props = heightsSum / s.Period()
	}
}

// Validate checks if the siteswap is valid.
func (s *VanillaSiteswap) Validate() error {
	s.init()
	covered := make([]int, s.Period())
	for i, h := range s.heights {
		covered[(i+int(h))%s.Period()]++
	}
	for i, c := range covered {
		if c > 1 {
			return fmt.Errorf("invalid siteswap: multiple throws in one beat at position %d with height %d", i, c)
		}
		if c == 0 {
			return fmt.Errorf("invalid siteswap: no throw in one beat at position %d", i)
		}
	}
	initialState := s.initializeState()
	states, err := s.iterate(initialState)
	if err != nil {
		return fmt.Errorf("states error: %w", err)
	}
	s.states = states
	// Maybe Normalize
	// 33 -> 3
	// 531531531 -> 531
	// if s.Period() != s.Period() {
	// 	s.heights = slices.Clone(s.heights[:s.Period()])
	// }
	return nil
}

// initializeState initializes the state of the siteswap.
func (s *VanillaSiteswap) initializeState() VanillaState {
	st := VanillaState(0)
	thrown := 0
	l := s.Period()
	lowerGuard := -int(s.Height()) - 1
	numProps := s.Props()
	// go backwards through thea beats until each prop is thrown
	for i := -1; i >= lowerGuard; i-- {
		h := s.heights[((i%l)+l)%l]
		t := i + int(h)
		if t < 0 {
			continue
		}
		st = st.setBit(t)
		thrown++
		if thrown >= numProps {
			return st
		}
	}
	return st
}

func (s *VanillaSiteswap) iterate(initialState VanillaState) (visited []VanillaState, err error) {
	visited = make([]VanillaState, 0, s.Period())
	current := initialState
	if initialState.Props() != s.Props() {
		return nil, fmt.Errorf("invalid initial state: %v", initialState)
	}
	visited = append(visited, current)
	for _, h := range s.heights {
		newSt, err := current.Transition(h)
		if err != nil {
			return nil, err
		}
		current = newSt.(VanillaState)
		visited = append(visited, newSt.(VanillaState))
	}
	if !StatesEqual(current, initialState) {
		return nil, fmt.Errorf("siteswap did not return to initial state: %v != %v", current, initialState)
	}
	return visited[:len(visited)-1], nil
}

// Vanilla creates a new vanilla siteswap with the given heights.
// The validity is not checked, so it is up to the caller to ensure that the heights are valid.
func Vanilla(heights ...Height) *VanillaSiteswap {
	s := &VanillaSiteswap{
		heights: heights,
	}
	s.init()
	return s
}

// Composition returns the composition of the siteswap with the given states.
// For composite siteswaps, it returns the cycles of states that form the composition.
// For a prime siteswap, it returns a single cycle containing {states}.
func (s *VanillaSiteswap) Composition() []*VanillaSiteswap {
	if s.Prime() {
		return []*VanillaSiteswap{s}
	}
	stack := make([]VanillaState, 0, s.Period())
	heights := make([]Height, 0, s.Period())
	visited := make(map[VanillaState]struct{}, s.Period())
	res := make([]*VanillaSiteswap, 0)
	for i, st := range s.states {
		if _, ok := visited[st]; !ok {
			visited[st] = struct{}{}
		} else {
			j := FindRightMostIndex(stack, st)
			if j < 0 {
				log.Fatalf("composition: state not found in stack index %d state %s", i, st.String())
			}
			cycle := slices.Clone(stack[j:])
			for _, s := range cycle[1:] {
				delete(visited, s)
			}
			res = append(res, &VanillaSiteswap{
				heights: slices.Clone(heights[j:]),
				props:   st.Props(),
				states:  cycle,
			})
			stack = stack[:j]
			heights = heights[:j]
		}
		stack = append(stack, st)
		heights = append(heights, s.heights[i])
	}
	cycle := slices.Clone(stack)
	return append(res, &VanillaSiteswap{
		heights: slices.Clone(heights),
		props:   s.Props(),
		states:  cycle,
	})
}

// normalizeRotation normalizes the siteswap by finding the rotation
// that starts with the smallest state.
// For example, 504 and 450 are equivalent, but we want to return 450
// 441 and 414 are equivalent, but we want to return 441
// It modifies the receiver's is modified in place.
func (s *VanillaSiteswap) normalizeRotation() (n *VanillaSiteswap) {
	ok, idx := s.isRotationNormalized()
	if ok || idx == 0 {
		// already normalized
		return s
	}
	n = &VanillaSiteswap{
		heights: append(s.heights[idx:], s.heights[:idx]...),
		states:  append(s.states[idx:], s.states[:idx]...),
	}
	n.init()
	return n
}

// isRotationNormalized checks if the siteswap is rotation normalized, i.e.,
// and returns the index of the rotation that would make it normalized.
// The canonical rotation starts with the smallest state; among rotations
// starting with the same state, the lexicographically largest heights
// sequence wins. Since the state sequence is fully determined by the first
// state and the heights, this is the least rotation of the per-beat keys
// (state ascending, height descending), which leastRotationIndex finds in
// O(n) instead of comparing all n rotations of length n.
func (s *VanillaSiteswap) isRotationNormalized() (ok bool, idx int) {
	states := slices.Collect(s.vanillaStates())
	keys := make([]beatKey, len(states))
	for i, st := range states {
		keys[i] = beatKey{state: st, height: s.heights[i]}
	}
	idx = leastRotationIndex(keys, compareBeatKeys)
	return idx == 0, idx
}

// beatKey is the per-beat sort key for rotation normalization.
type beatKey struct {
	state  VanillaState
	height Height
}

func compareBeatKeys(a, b beatKey) int {
	if c := cmp.Compare(a.state, b.state); c != 0 {
		return c
	}
	// on equal states prefer the larger height
	return cmp.Compare(b.height, a.height)
}

// Normalize returns a normalized version of the siteswap.
func (s *VanillaSiteswap) Normalize() *VanillaSiteswap {
	return s.normalizeRotation()
}

func compareVanilla(a, b *VanillaSiteswap) int {
	return slices.Compare(a.heights, b.heights)
}

// Entry returns an entry sequence for the siteswap.
// From the ground state, this sequence leads to the first state in the siteswap.
func (s *VanillaSiteswap) Entry() []Height {
	es := make([]Height, 0)
	if !s.Excited() {
		return es
	}
	// 1101
	// Iterate over the bits of the
	st := s.states[0]
	return st.entry()
}

// Exit returns an exit sequence for the siteswap.
// This sequence leads from the first state in the siteswap to the ground state.
func (s *VanillaSiteswap) Exit() []Height {
	es := make([]Height, 0)
	if !s.Excited() {
		return es
	}
	st := s.states[0]
	return st.exit()
}

// Orbits returns the orbits of the siteswap, that is, the sequence of throws
// for each prop in the siteswap.
func (s *VanillaSiteswap) Orbits() (orbits [][]Height, siteswaps []*VanillaSiteswap) {
	// is wrong if not normalized, e.g., 12345 does not reacht the 5 orbit, only 3x 1234
	s = s.normalizeRotation()
	start := 0
	for range s.Props() {
		h := s.heights[start]
		for h == 0 {
			start = (start + 1) % s.Period()
			h = s.heights[start]
		}
		orbit := []Height{h}
		for j := (start + int(s.heights[start])) % s.Period(); j != start; j = (j + int(s.heights[j])) % s.Period() {
			if s.heights[j] == 0 {
				panic(fmt.Sprintf("orbit: height is zero at index %d", j))
			}
			orbit = append(orbit, s.heights[j])
		}
		orbits = append(orbits, orbit)
		start = (start + 1) % s.Period()
	}

	siteswaps = make([]*VanillaSiteswap, 0, len(orbits))
	for _, orbit := range orbits {
		co := FromOrbit(orbit)
		siteswaps = append(siteswaps, co.normalizeRotation())
	}
	for i, s := range siteswaps {
		orbits[i] = compressOrbit(s)
	}
	return
}

// FromOrbit creates a VanillaSiteswap from a single orbit.
// ensures vs.Props() == 1
func FromOrbit(orbit []Height) (vs *VanillaSiteswap) {
	// Create a new VanillaSiteswap instance
	heights := make([]Height, Sum(orbit))
	a := 0
	for _, h := range orbit {
		heights[a] = h
		a += int(h)
	}
	v := Vanilla(heights...)
	return v
}

// requires s.Props() == 1
func compressOrbit(s *VanillaSiteswap) []Height {
	h := slices.Clone(s.heights)
	return slices.DeleteFunc(h, func(height Height) bool {
		return height == 0
	})
}

// Difficulty computes a heuristic difficulty for the siteswap based on the heights.
func (s *VanillaSiteswap) Difficulty() float64 {
	xs := Map(s.heights, func(h Height) Height {
		if h == 0 || h == 2 {
			return Height(s.Props())
		}
		return h
	})
	deviations := 0.0
	i := 0
	for _, h := range xs {
		d := float64(h) - float64(s.Props())
		if d > 0 {
			deviations += d * d
			i++
		}
	}
	differences := 0.0
	for i := range xs {
		j := (i + 1) % len(xs)
		differences += math.Abs(float64(xs[i]) - float64(xs[j]))
	}
	// No throws above the base height: avoid 0/0 producing NaN,
	// which encoding/json cannot marshal.
	if i == 0 {
		return 0
	}
	return math.Sqrt(deviations) / float64(i)
}

// Scramblable return whether this siteswap is valid no matter how the throws are permuted.
func (s *VanillaSiteswap) Scramblable() bool {
	p := s.Period()
	c := int(s.heights[0]) % p
	for _, h := range s.heights[1:] {
		if int(h)%p != c {
			return false
		}
	}
	return true
}

type permutation []int

// permutation return the permutation representation of the siteswap,
// the landing position of each throw modulo the period.
func (s *VanillaSiteswap) permutation() permutation {
	n := s.Period()
	perm := make([]int, n)
	for i, h := range s.heights {
		perm[i] = (i + int(h)) % n
	}
	return perm
}

func (p permutation) apply(xs []int) []int {
	result := make([]int, len(xs))
	for i, j := range p {
		result[i] = xs[j]
	}
	return result
}

func (p permutation) inverse() permutation {
	n := len(p)
	inv := make([]int, n)
	for i, j := range p {
		inv[j] = i
	}
	return inv
}

// Inverse returns the inverse pattern of the siteswap
// As described in the mathematics of juggling.
func (s *VanillaSiteswap) Inverse() *VanillaSiteswap {
	n := s.Period()
	p := s.permutation()
	pi := p.inverse()
	heights := make([]Height, len(pi))
	for i, j := range pi {
		heights[n-i-1] = s.heights[j]
	}
	v := Vanilla(heights...)
	return v
}
