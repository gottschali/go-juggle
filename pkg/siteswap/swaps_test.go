package siteswap

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestSwap(t *testing.T) {
	// 531: swapping the 5 and the 3 (distance 1) gives 441.
	s, err := Vanilla(5, 3, 1).Swap(0, 1)
	require.NoError(t, err)
	assert.Equal(t, "441", s.String())

	_, err = Vanilla(5, 3, 1).Swap(0, 0)
	require.Error(t, err)
	// The 1 cannot reach two sites ahead.
	_, err = Vanilla(5, 3, 1).Swap(2, 1)
	require.Error(t, err)
	// The result must stay within the height cap.
	_, err = Vanilla(2, MaxThrowHeight).Swap(0, 1)
	require.Error(t, err)
}

func TestSwapKeepsPatternsValid(t *testing.T) {
	found := must.OK(NewGenerator(4, 4, 8).Generate())(t)
	require.NotEmpty(t, found)
	for _, p := range found {
		for _, heights := range swapNeighbors(p.heights) {
			n := Vanilla(heights...)
			require.NoError(t, n.Validate(), "%s", n)
			assert.Equal(t, p.Props(), n.Props())
		}
	}
}

func TestRepeat(t *testing.T) {
	assert.Equal(t, "531531", Vanilla(5, 3, 1).Repeat(2).String())
}

func TestSwapPath(t *testing.T) {
	start := must.OK(Vanilla(5, 3, 1).RotationNormalized())(t)
	target := must.OK(Vanilla(4, 4, 1).RotationNormalized())(t)
	path := must.OK(SwapPath(start, target))(t)
	require.Len(t, path, 2)
	assert.Equal(t, "531", path[0].String())
	assert.Equal(t, "441", path[1].String())

	path = must.OK(SwapPath(start, start))(t)
	assert.Len(t, path, 1)
}

func TestDeriveSteps(t *testing.T) {
	steps := must.OK(DeriveSteps(Vanilla(5, 3, 1), Vanilla(3)))(t)
	require.NotEmpty(t, steps)
	assert.True(t, steps[0].Repeat)
	assert.Equal(t, 3, steps[0].K)
	assert.Equal(t, "531", steps[len(steps)-1].After.String())

	_, err := DeriveSteps(Vanilla(4, 4, 1), Vanilla(3, 3, 3))
	require.NoError(t, err)
	_, err = DeriveSteps(Vanilla(4, 3), Vanilla(3))
	require.Error(t, err)
	_, err = DeriveSteps(Vanilla(5, 3, 1), Vanilla(4))
	require.Error(t, err)
}
