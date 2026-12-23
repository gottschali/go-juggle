package siteswap

import (
	"fmt"
	"slices"

	"github.com/gottschali/go-juggle/pkg/prelude"
)

// The converse of the average theorem: throws whose average is a whole
// number can always be put in an order that juggles. It is a case of
// Marshall Hall's 1952 theorem on abelian groups; Rearrange follows the
// constructive proof in Polster's The Mathematics of Juggling (2.6.4), after
// Dean Hickerson's summary.
//
// Everything is modulo the period p. A sequence juggles when the landing
// sites i + h_i are all different. The proof starts from 00...0, which
// juggles, and changes two throws at a time into the wanted ones, keeping
// the sum (so the average) whole. After each change, hallSwap moves throws
// between beats until the landing sites are all different again.

// Rearrange orders the given throws into a siteswap, in its canonical
// rotation. The second result is the permutation: the throw at beat i is
// heights[perm[i]]. It fails when
// there are no throws or their average is not a whole number.
func Rearrange(heights ...Height) (*VanillaSiteswap, []int, error) {
	p := len(heights)
	if p == 0 {
		return nil, nil, fmt.Errorf("no throws to rearrange")
	}
	sum := int(prelude.Sum(heights))
	if sum%p != 0 {
		return nil, nil, fmt.Errorf("the throws average %d/%d, not a whole number", sum, p)
	}

	if p == 1 {
		return Vanilla(heights[0]), []int{0}, nil
	}

	a := newArrangement(p)
	// Step k puts the input's throw k in place of the running remainder and
	// a placeholder 0, and the new remainder r - h_k in the other place, so
	// the sum stays whole. At the last step that remainder is the last throw.
	for k := range p - 1 {
		rem := a.find(remainder)
		next := token{height: Height(mod(int(a.beats[rem].height)-int(heights[k]), p)), input: remainder}
		if k == p-2 {
			next = token{height: heights[p-1], input: p - 1}
		}
		a.hallSwap(rem, a.find(placeholder), token{height: heights[k], input: k}, next)
	}

	out := make([]Height, p)
	for i, t := range a.beats {
		out[i] = t.height
	}
	// Start at the canonical rotation, 97531 rather than 53197. Unlike
	// Normalize it keeps the period, so every input throw has its beat.
	s := Vanilla(out...)
	if _, idx := s.isRotationNormalized(); idx != 0 {
		out = rotated(out, idx)
		s = Vanilla(out...)
	}
	return s, stablePermutation(heights, out), nil
}

// stablePermutation maps each beat of out to a throw of in with its height.
// Equal throws are interchangeable, so they are matched in order: the first
// 0 of the input goes to the first 0 of the siteswap, and so on, and their
// arrows never cross.
func stablePermutation(in, out []Height) []int {
	unused := map[Height][]int{}
	for j, h := range in {
		unused[h] = append(unused[h], j)
	}
	perm := make([]int, len(out))
	for i, h := range out {
		perm[i] = unused[h][0]
		unused[h] = unused[h][1:]
	}
	return perm
}

// token is a throw on its way through the proof: one of the input's
// (input is its index), or one the proof uses in between.
type token struct {
	height Height
	input  int
}

const (
	placeholder = -1 // a 0 of the starting 00...0 not yet replaced
	remainder   = -2 // the running remainder, see Rearrange
)

// arrangement is the throws at each beat, landing on distinct sites.
type arrangement struct {
	p     int
	beats []token
}

func newArrangement(p int) *arrangement {
	beats := make([]token, p)
	for i := range beats {
		beats[i] = token{input: placeholder}
	}
	beats[0].input = remainder
	return &arrangement{p: p, beats: beats}
}

// find is the first beat whose throw is the given input index.
func (a *arrangement) find(input int) int {
	return slices.IndexFunc(a.beats, func(t token) bool { return t.input == input })
}

func (a *arrangement) site(beat int, h Height) int {
	return (beat + int(h)) % a.p
}

// hallSwap replaces the throws at beats a0 and a1 by b0 and b1, whose sum
// is the same modulo the period, and moves throws between beats until every
// site is landed on once again: the lemma of the proof.
//
// With a0 and a1 cleared, c0 and c1 are the two sites no throw lands on, and
// a0 + a1 + b0 + b1 = c0 + c1. If b0 or b1 fits at a0 (lands on c0 or c1),
// the other fits at a1. Otherwise b0 goes to the beat x that lands it on c0,
// and the throw that was there takes b0's place. The x are all different,
// so this ends within p-2 moves.
func (a *arrangement) hallSwap(a0, a1 int, b0, b1 token) {
	c0 := a.site(a0, a.beats[a0].height)
	c1 := a.site(a1, a.beats[a1].height)
	for range a.p {
		if s := a.site(a0, b0.height); s == c0 || s == c1 {
			a.beats[a0], a.beats[a1] = b0, b1
			return
		}
		if s := a.site(a0, b1.height); s == c0 || s == c1 {
			a.beats[a0], a.beats[a1] = b1, b0
			return
		}
		x := mod(c0-int(b0.height), a.p)
		b2 := a.beats[x]
		a.beats[x] = b0
		b0, c0, c1 = b2, c1, a.site(x, b2.height)
	}
	panic("hallSwap: no rearrangement within the period, which the theorem rules out")
}

func mod(a, p int) int {
	return ((a % p) + p) % p
}
