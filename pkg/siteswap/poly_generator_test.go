package siteswap

import (
	"fmt"
	"maps"
	"slices"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

// bruteForcePolyrhythms is every polyrhythm of the rhythm with the props,
// cycles and values up to maxValue, as canonical forms, found by writing
// every throw every way it can land and reading what comes out.
func bruteForcePolyrhythms(t *testing.T, r Polyrhythm, props, cycles int, maxValue Height) []string {
	t.Helper()
	unit := polyUnit(r.Slow)
	cycle := 2 * r.Fast * unit
	period := cycles * cycle
	every := [2]int{2 * unit, cycle / r.Slow}
	type site struct{ at, hand int }
	var sites []site
	for c := range cycles {
		for hand := range 2 {
			for at := c * cycle; at < (c+1)*cycle; at += every[hand] {
				sites = append(sites, site{at, hand})
			}
		}
	}
	// the ways each site can throw: 0, or a value landing where a hand throws
	options := make([][]string, len(sites))
	for i, s := range sites {
		options[i] = []string{"0"}
		for h := 1; h <= int(maxValue)*unit; h++ {
			for to := range 2 {
				if (s.at+h)%period%every[to] == 0 {
					v := formatValue(newValue(h, unit))
					if to != s.hand {
						v += "x"
					}
					options[i] = append(options[i], v)
				}
			}
		}
	}
	found := map[string]bool{}
	choice := make([]int, len(sites))
	for {
		var sb strings.Builder
		k := 0
		for range cycles {
			sb.WriteString("(")
			for hand, n := range []int{r.Fast, r.Slow} {
				if hand > 0 {
					sb.WriteString(",")
				}
				values := make([]string, n)
				for j := range values {
					values[j] = options[k][choice[k]]
					k++
				}
				sb.WriteString("{" + strings.Join(values, ",") + "}")
			}
			sb.WriteString(")")
		}
		if s, err := New(sb.String()); err == nil && s.Props == props {
			found[s.Normalized] = true
		}
		i := 0
		for ; i < len(choice) && choice[i] == len(options[i])-1; i++ {
			choice[i] = 0
		}
		if i == len(choice) {
			break
		}
		choice[i]++
	}
	return slices.Sorted(maps.Keys(found))
}

func TestGeneratePolyrhythmsFindsEveryPattern(t *testing.T) {
	for _, tc := range []struct {
		rhythm        Polyrhythm
		props, cycles int
		maxValue      Height
	}{
		{Polyrhythm{3, 2}, 3, 1, 5},
		{Polyrhythm{3, 2}, 4, 1, 6},
		{Polyrhythm{2, 1}, 3, 1, 6},
		{Polyrhythm{2, 1}, 3, 2, 4},
		{Polyrhythm{4, 3}, 3, 1, 5},
	} {
		t.Run(fmt.Sprintf("%s %d props %d cycles up to %d", tc.rhythm, tc.props, tc.cycles, tc.maxValue), func(t *testing.T) {
			want := bruteForcePolyrhythms(t, tc.rhythm, tc.props, tc.cycles, tc.maxValue)
			require.NotEmpty(t, want)
			got := map[string]bool{}
			for _, s := range must.OK(NewPolyGenerator(tc.rhythm, tc.props, tc.cycles, tc.maxValue).Generate())(t) {
				assert.True(t, s.Flags.Polyrhythm, s.Notation)
				assert.Equal(t, tc.props, s.Props, s.Notation)
				assert.Equal(t, tc.cycles, s.Period, s.Notation)
				got[s.Normalized] = true
			}
			assert.Equal(t, want, slices.Sorted(maps.Keys(got)))
		})
	}
}

func TestGeneratePolyrhythms(t *testing.T) {
	got := must.OK(NewPolyGenerator(Polyrhythm{3, 2}, 4, 1, 6).WithHeights([]Height{4, 6}).Generate())(t)
	assert.Equal(t, []string{"({4,4,4},{6,6})", "({4,4x,4},{6x,6})", "({6,4x,4},{4x,6})", "({6x,4,4},{4x,6})"},
		notations(got), "the 4 ball fountain and its crossing variants, when only 4s and 6s are allowed")

	got = must.OK(NewPolyGenerator(Polyrhythm{3, 2}, 3, 1, 5).WithMustHeights([]Height{5}).Generate())(t)
	require.NotEmpty(t, got)
	for _, s := range got {
		assert.Contains(t, s.Notation, "5", s.Notation)
	}

	var streamed int
	_, err := NewPolyGenerator(Polyrhythm{3, 2}, 4, 1, 6).WithPatternFunc(func(*Siteswap) bool {
		streamed++
		return streamed < 2
	}).Generate()
	require.NoError(t, err)
	assert.Equal(t, 2, streamed)

	for _, bad := range []PolyGenerator{
		NewPolyGenerator(Polyrhythm{2, 2}, 4, 1, 6),
		NewPolyGenerator(Polyrhythm{2, 3}, 4, 1, 6),
		NewPolyGenerator(Polyrhythm{3, 2}, 0, 1, 6),
		NewPolyGenerator(Polyrhythm{3, 2}, 4, 0, 6),
	} {
		_, err := bad.Generate()
		assert.Error(t, err)
	}
}
