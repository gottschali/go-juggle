package siteswap

import (
	"fmt"
	"slices"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

// Independent reference implementation for counting multiplex juggling
// sequences, used to cross-check GenerateMultiplex. It walks the
// Butler–Graham bucket state graph directly (see
// references/butler-graham-enumerating-multiplex-juggling.pdf and
// references/butler12.pdf): a state is a landing schedule, a transition
// shifts the schedule and redistributes the balls of the bottom bucket.
// The number of juggling sequences of period n is the number of closed
// walks of length n, summed over all states.

type refState []int

func (s refState) key() string {
	return fmt.Sprint([]int(s))
}

func refTrim(s refState) refState {
	for len(s) > 0 && s[len(s)-1] == 0 {
		s = s[:len(s)-1]
	}
	return slices.Clone(s)
}

// refAllStates enumerates landing schedules: sum = props, parts <= multiplex,
// length <= maxLen.
func refAllStates(props, multiplex, maxLen int) []refState {
	var res []refState
	cur := make(refState, maxLen)
	var gen func(rem, idx int)
	gen = func(rem, idx int) {
		if rem == 0 {
			res = append(res, refTrim(cur))
			return
		}
		if idx >= maxLen {
			return
		}
		for v := 0; v <= min(multiplex, rem); v++ {
			cur[idx] = v
			gen(rem-v, idx+1)
		}
		cur[idx] = 0
	}
	gen(props, 0)
	return res
}

// refTransitions returns the next state for every distinct throw multiset:
// the bottom bucket's balls are redistributed into the shifted schedule,
// no bucket may exceed the multiplex capacity.
func refTransitions(s refState, multiplex, maxLen int) []refState {
	shifted := make(refState, maxLen)
	for i := 1; i < len(s); i++ {
		shifted[i-1] = s[i]
	}
	landing := 0
	if len(s) > 0 {
		landing = s[0]
	}
	var nexts []refState
	var gen func(rem, maxPos int)
	gen = func(rem, maxPos int) {
		if rem == 0 {
			nexts = append(nexts, refTrim(shifted))
			return
		}
		// weakly decreasing positions, so each multiset is built exactly once
		for p := maxPos; p >= 1; p-- {
			if shifted[p-1] < multiplex {
				shifted[p-1]++
				gen(rem-1, p)
				shifted[p-1]--
			}
		}
	}
	gen(landing, maxLen)
	return nexts
}

// refCountSequences counts closed walks of length period over all states.
func refCountSequences(props, multiplex, period, maxHeight int) int {
	states := refAllStates(props, multiplex, maxHeight)
	idx := map[string]int{}
	for i, s := range states {
		idx[s.key()] = i
	}
	total := 0
	for start := range states {
		ways := make([]int, len(states))
		ways[start] = 1
		for range period {
			next := make([]int, len(states))
			for i, w := range ways {
				if w == 0 {
					continue
				}
				for _, ns := range refTransitions(states[i], multiplex, maxHeight) {
					if j, ok := idx[ns.key()]; ok {
						next[j] += w
					}
				}
			}
			ways = next
		}
		total += ways[start]
	}
	return total
}

// TestGenerateMultiplexPatterns checks the number of multiplex juggling
// patterns (rotations deduplicated). Expected values are the cumulative
// counts over divisors d|n of the minimal-period pattern counts in
// Butler/Choi/Kim/Seo, Tables 2 (kappa=2) and 3 (kappa=3)
// (references/butler12.pdf); for multiplex=1 they are the classic
// pattern counts for 3 balls.
func TestGenerateMultiplexPatterns(t *testing.T) {
	tt := []struct {
		multiplex    uint
		props        uint
		expectedLens []int
	}{
		{
			multiplex:    1,
			props:        3,
			expectedLens: []int{0, 1, 4, 13},
		},
		{
			// Table 2, b=2: minimal 2, 4, 13, 37 -> cumulative
			multiplex:    2,
			props:        2,
			expectedLens: []int{0, 2, 6, 15, 43},
		},
		{
			// Table 2, b=3: minimal 2, 9, 47 -> cumulative
			multiplex:    2,
			props:        3,
			expectedLens: []int{0, 2, 11, 49},
		},
		{
			// Table 3, b=3: minimal 3, 12, 63 -> cumulative
			multiplex:    3,
			props:        3,
			expectedLens: []int{0, 3, 15, 66},
		},
	}
	for _, tc := range tt {
		t.Run(fmt.Sprintf("multiplex=%d,props=%d", tc.multiplex, tc.props), func(t *testing.T) {
			for period, expectedLen := range tc.expectedLens {
				t.Run(fmt.Sprintf("period=%d", period), func(t *testing.T) {
					maxHeight := Height(tc.props * uint(period))
					res := GenerateMultiplexPatterns(tc.props, uint(period), maxHeight, tc.multiplex, nil)
					assert.Len(t, res, expectedLen)
				})
			}
		})
	}
}

// TestGenerateMultiplexMatchesReference cross-checks GenerateMultiplex
// against the independent state-graph reference implementation.
// maxHeight is set to props*period so the bound never excludes patterns.
func TestGenerateMultiplexMatchesReference(t *testing.T) {
	tt := []struct {
		props, multiplex, maxPeriod int
	}{
		{props: 2, multiplex: 1, maxPeriod: 4},
		{props: 3, multiplex: 1, maxPeriod: 3},
		{props: 2, multiplex: 2, maxPeriod: 4},
		{props: 3, multiplex: 2, maxPeriod: 3},
		{props: 3, multiplex: 3, maxPeriod: 3},
		{props: 4, multiplex: 2, maxPeriod: 2},
	}
	for _, tc := range tt {
		for period := 1; period <= tc.maxPeriod; period++ {
			name := fmt.Sprintf("props=%d,multiplex=%d,period=%d", tc.props, tc.multiplex, period)
			t.Run(name, func(t *testing.T) {
				maxHeight := tc.props * period
				want := refCountSequences(tc.props, tc.multiplex, period, maxHeight)
				got := GenerateMultiplex(uint(tc.props), uint(period), Height(maxHeight), uint(tc.multiplex), nil)
				assert.Len(t, got, want)
			})
		}
	}
}

// TestGenerateMultiplexPatternsVanillaAnalyses checks that a generated
// pattern without a multiplex comes back with what only vanilla patterns
// have, as the vanilla generator gives it.
func TestGenerateMultiplexPatternsVanillaAnalyses(t *testing.T) {
	got := GenerateMultiplexPatterns(3, 3, 5, 2, nil)
	i := slices.IndexFunc(got, func(s *Siteswap) bool { return s.Notation == "531" })
	require.GreaterOrEqual(t, i, 0, "531 not generated")
	want := must.OK(New("531"))(t)
	assert.Equal(t, want, got[i])
}
