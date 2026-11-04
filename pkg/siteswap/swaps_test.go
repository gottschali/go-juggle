package siteswap

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func hs(v ...Height) []Height { return v }

func TestSwapSites(t *testing.T) {
	// 531: swapping the 5 and the 3 (distance 1) gives 441.
	assert.True(t, CanSwapSites(hs(5, 3, 1), 0, 1))
	assert.Equal(t, hs(4, 4, 1), SwapSites(hs(5, 3, 1), 0, 1))
	assert.False(t, CanSwapSites(hs(5, 3, 1), 0, 0))
	// The 1 cannot reach two sites ahead.
	assert.False(t, CanSwapSites(hs(5, 3, 1), 2, 1))
	// The result must stay within the height cap.
	assert.False(t, CanSwapSites(hs(2, MaxThrowHeight), 0, 1))
}

func TestSwapKeepsValidity(t *testing.T) {
	pats, err := EnumeratePatterns(4, 4)
	require.NoError(t, err)
	for _, p := range pats {
		for from := range p {
			for to := range p {
				if CanSwapSites(p, from, to) {
					assert.True(t, IsValidHeights(SwapSites(p, from, to)), "%v %d %d", p, from, to)
				}
			}
		}
	}
}

func TestCanonicalHeights(t *testing.T) {
	assert.Equal(t, hs(5, 3, 1), CanonicalHeights(hs(1, 5, 3)))
	assert.Equal(t, hs(5, 3, 1), CanonicalHeights(hs(3, 1, 5)))
}

func TestRepeatPattern(t *testing.T) {
	assert.Equal(t, hs(5, 3, 1, 5, 3, 1), RepeatPattern(hs(5, 3, 1), 2))
}

func TestEnumeratePatterns(t *testing.T) {
	pats, err := EnumeratePatterns(3, 3)
	require.NoError(t, err)
	assert.Contains(t, pats, hs(5, 3, 1))
	assert.Contains(t, pats, hs(4, 4, 1))
	assert.Contains(t, pats, hs(3, 3, 3))
	for _, p := range pats {
		assert.True(t, IsValidHeights(p))
		assert.Equal(t, p, CanonicalHeights(p))
	}
}

func TestSwapPath(t *testing.T) {
	path, err := SwapPath(hs(5, 3, 1), hs(4, 4, 1))
	require.NoError(t, err)
	assert.Equal(t, [][]Height{hs(5, 3, 1), hs(4, 4, 1)}, path)

	path, err = SwapPath(hs(3, 3, 3), hs(3, 3, 3))
	require.NoError(t, err)
	assert.Len(t, path, 1)
}

func TestDeriveSteps(t *testing.T) {
	steps, err := DeriveSteps(hs(5, 3, 1), hs(3))
	require.NoError(t, err)
	require.NotEmpty(t, steps)
	assert.True(t, steps[0].Repeat)
	assert.Equal(t, 3, steps[0].K)
	assert.Equal(t, hs(5, 3, 1), steps[len(steps)-1].After)

	_, err = DeriveSteps(hs(4, 4, 1), hs(3, 3, 3))
	require.NoError(t, err)
	_, err = DeriveSteps(hs(4, 3), hs(3))
	require.Error(t, err)
	_, err = DeriveSteps(hs(5, 3, 1), hs(4))
	require.Error(t, err)
}
