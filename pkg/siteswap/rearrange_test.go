package siteswap

import (
	"slices"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The worked example of the lemma in The Mathematics of Juggling (2.6.4):
// in 53052630 the 0 at beat 2 and the 2 at beat 4 become two 1s, and the
// swaps end in 01531635.
func TestHallSwapBookExample(t *testing.T) {
	a := &arrangement{p: 8}
	for i, h := range []Height{5, 3, 0, 5, 2, 6, 3, 0} {
		a.beats = append(a.beats, token{height: h, input: i})
	}
	a.hallSwap(2, 4, token{height: 1, input: 8}, token{height: 1, input: 9})
	var got []Height
	for _, t := range a.beats {
		got = append(got, t.height)
	}
	assert.Equal(t, "01531635", joinHeights(got))
}

func TestRearrange(t *testing.T) {
	for _, in := range [][]Height{
		{0},
		{7},
		{1, 2, 3}, // 6 / 3
		{5, 1, 3}, // already a siteswap, 531 rearranged
		{2, 3, 3, 0, 5, 5},
		{1, 1, 1, 13}, // heights well above the period
		{9, 0, 0, 0, 0, 0, 0, 0, 0},
	} {
		s, perm, err := Rearrange(in...)
		require.NoError(t, err, "%v", in)
		requireRearranged(t, in, s, perm)
	}
}

func TestRearrangeNormalizesRotation(t *testing.T) {
	s, perm, err := Rearrange(5, 7, 3, 9, 1)
	require.NoError(t, err)
	assert.Equal(t, "97531", s.String())
	assert.Equal(t, []int{3, 1, 0, 2, 4}, perm)
}

func TestRearrangeRejects(t *testing.T) {
	_, _, err := Rearrange()
	require.Error(t, err)
	_, _, err = Rearrange(1, 2)
	require.Error(t, err)
}

// Every sequence of period up to 6 with throws up to 7 and a whole average.
func TestRearrangeExhaustive(t *testing.T) {
	const maxHeight = 7
	for p := 1; p <= 6; p++ {
		in := make([]Height, p)
		var walk func(i, sum int)
		walk = func(i, sum int) {
			if i == p {
				if sum%p != 0 {
					return
				}
				s, perm, err := Rearrange(slices.Clone(in)...)
				require.NoError(t, err, "%v", in)
				requireRearranged(t, in, s, perm)
				return
			}
			for h := range Height(maxHeight + 1) {
				in[i] = h
				walk(i+1, sum+int(h))
			}
		}
		walk(0, 0)
	}
}

func requireRearranged(t *testing.T, in []Height, s *VanillaSiteswap, perm []int) {
	t.Helper()
	require.NoError(t, s.Validate(), "%v gave %s", in, s)
	ok, _ := s.isRotationNormalized()
	require.True(t, ok, "%v gave %s, not in canonical rotation", in, s)
	require.Len(t, perm, len(in))
	sorted := slices.Clone(perm)
	slices.Sort(sorted)
	for i := range sorted {
		require.Equal(t, i, sorted[i], "%v: %v is not a permutation", in, perm)
	}
	for i, j := range perm {
		require.Equal(t, in[j], s.heights[i], "%v: beat %d", in, i)
	}
}
