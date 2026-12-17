package siteswap

import (
	"math/rand"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRandomVanillaIsValid(t *testing.T) {
	for _, tt := range []struct {
		props, period int
		maxHeight     Height
	}{
		{3, 3, 5}, {3, 5, 7}, {4, 7, 9}, {5, 12, 11}, {2, 1, 2}, {7, 9, 20},
	} {
		made := 0
		for range 500 {
			v, ok := RandomVanilla(tt.props, tt.period, tt.maxHeight, rand.Intn)
			if !ok {
				continue
			}
			made++
			require.Equal(t, tt.period, v.Period())
			ss := v.Dump()
			assert.Equal(t, tt.props, ss.Props, "%s", ss.Notation)
			assert.LessOrEqual(t, ss.MaxHeight, tt.maxHeight, "%s", ss.Notation)
			// A real, closed pattern that can be parsed back.
			parsed, err := NewVanilla(ss.Notation)
			require.NoError(t, err, ss.Notation)
			assert.Equal(t, tt.props, parsed.Props(), ss.Notation)
			// In canonical rotation, as the search reports them.
			ok, _ = v.isRotationNormalized()
			assert.True(t, ok, ss.Notation)
		}
		assert.Positive(t, made, "no draw fit for %+v", tt)
	}
}

func TestRandomVanillaCannotFit(t *testing.T) {
	_, ok := RandomVanilla(5, 3, 4, rand.Intn) // top throw below the props
	assert.False(t, ok)
	_, ok = RandomVanilla(0, 3, 5, rand.Intn)
	assert.False(t, ok)
}

// Everything it draws is among the patterns the search finds, and it reaches
// most of them.
func TestRandomVanillaReachesThePatterns(t *testing.T) {
	heights := []Height{0, 1, 2, 3, 4, 5}
	want := map[string]bool{}
	for _, v := range generate(3, 4, heights, nil) {
		want[v.Dump().Notation] = true
	}
	seen := map[string]bool{}
	for range 5000 {
		if v, ok := RandomVanilla(3, 4, 5, rand.Intn); ok {
			n := v.Dump().Notation
			require.True(t, want[n], "%s is not a period 4, 3 prop pattern", n)
			seen[n] = true
		}
	}
	assert.Len(t, seen, len(want), "reached %d of %d patterns", len(seen), len(want))
}

func TestVanillaPeriodWeights(t *testing.T) {
	// The numbers of 5 ball patterns up to throw 9 by period, counted by the
	// generator. The weights count a repeat of a shorter pattern as a fraction,
	// which is why short periods are a little off and long ones exact.
	got := VanillaPeriodWeights(5, 9, 7)
	want := []float64{0, 1, 5, 17, 63, 212, 817, 2999}
	require.Len(t, got, len(want))
	for p := 1; p < len(want); p++ {
		assert.InEpsilon(t, want[p], got[p], 0.12, "period %d", p)
	}
	assert.Nil(t, VanillaPeriodWeights(5, 70, 7), "heights beyond a word are not counted")
	assert.Nil(t, VanillaPeriodWeights(5, 4, 7), "no room for the props")
}
