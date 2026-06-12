package siteswap

import (
	"fmt"
	"testing"

	"golang.org/x/exp/slices"
)

func TestGenerateVanilla(t *testing.T) {
	tests := []struct {
		props     int
		period    int
		maxHeight Height
		expected  []*VanillaSiteswap
	}{
		{
			props:     1,
			period:    1,
			maxHeight: 10,
			expected: []*VanillaSiteswap{
				Vanilla(1),
			},
		},
		{
			props:     2,
			period:    2,
			maxHeight: 10,
			expected: []*VanillaSiteswap{
				Vanilla(2, 2),
				Vanilla(3, 1),
				Vanilla(4, 0),
			},
		},
		{
			props:     3,
			period:    2,
			maxHeight: 9,
			expected: []*VanillaSiteswap{
				Vanilla(3, 3),
				Vanilla(4, 2),
				Vanilla(5, 1),
				Vanilla(6, 0),
			},
		},
		{
			props:     3,
			period:    3,
			maxHeight: 2,
			expected:  []*VanillaSiteswap{},
		},
		{
			props:     3,
			period:    3,
			maxHeight: 3,
			expected: []*VanillaSiteswap{
				Vanilla(3, 3, 3),
			},
		},
		{
			props:     3,
			period:    3,
			maxHeight: 4,
			expected: []*VanillaSiteswap{
				Vanilla(3, 3, 3),
				Vanilla(4, 2, 3),
				Vanilla(4, 4, 1),
			},
		},
		{
			props:     3,
			period:    3,
			maxHeight: 5,
			expected: []*VanillaSiteswap{
				Vanilla(3, 3, 3),
				Vanilla(4, 2, 3),
				Vanilla(4, 4, 1),
				Vanilla(4, 5, 0),
				Vanilla(5, 2, 2),
				Vanilla(5, 3, 1),
			},
		},
		{
			props:     3,
			period:    3,
			maxHeight: 9,
			expected: []*VanillaSiteswap{
				Vanilla(3, 3, 3),
				Vanilla(4, 2, 3),
				Vanilla(4, 4, 1),
				Vanilla(4, 5, 0),
				Vanilla(5, 2, 2),
				Vanilla(5, 3, 1),
				Vanilla(6, 0, 3),
				Vanilla(6, 1, 2),
				Vanilla(6, 3, 0),
				Vanilla(7, 1, 1),
				Vanilla(7, 2, 0),
				Vanilla(8, 0, 1),
				Vanilla(9, 0, 0),
			},
		},
	}

	for _, tt := range tests {
		name := fmt.Sprintf("props=%d,period=%d,maxHeight=%d", tt.props, tt.period, tt.maxHeight)
		t.Run(name, func(t *testing.T) {
			res, err := NewGenerator(tt.props, tt.period, tt.maxHeight).Generate()
			if err != nil {
				t.Logf("Generate(%d, %d, %d) returned error: %v", tt.props, tt.period, tt.maxHeight, err)
			}
			if slices.CompareFunc(res, tt.expected, compareVanilla) != 0 {
				t.Errorf("expected siteswaps %v generated: %v", tt.expected, res)
			}
			expectedCount := generateNum(uint(tt.props), uint(tt.period), tt.maxHeight)
			if len(res) != expectedCount {
				t.Errorf("expected %d siteswaps, got %d", expectedCount, len(res))
			}
		})
	}
}

func TestGenerateNumPeriods(t *testing.T) {
	tests := []struct {
		props        uint
		expectedNums []int
	}{
		{
			props: 1,
			// For periods 1, 2, ..
			// A008965
			// Number of necklaces of sets of beads containing a total of n beads.
			expectedNums: []int{1, 2, 3, 5, 7, 13, 19, 35, 59, 107, 187, 351, 631},
			// 1181, 2191, 4115, 7711, 14601, 27595, 52487, 99879, 190745, 364723,
			// 699251, 1342183, 2581427, 4971067, 9587579, 18512791, 35792567, 69273667,
			// 134219795, 260301175, 505294127, 981706831, 1908881899, 3714566311, 7233642929,

			// 11, 20
			// 111, 210, 300
		},
	}

	for _, tt := range tests {
		for period := 1; period <= len(tt.expectedNums); period++ {
			maxHeight := Height(tt.props * uint(period))
			num := generateNum(tt.props, uint(period), maxHeight)
			if num != tt.expectedNums[period-1] {
				t.Errorf("generateNum(%d, %d, %d) = %d; want %d", tt.props, period, maxHeight, num, tt.expectedNums[period-1])
			}
		}
	}
}

func TestGenerateNumMaxHeight(t *testing.T) {
	// did not verify these, for now just regressions
	tests := []struct {
		period       uint
		props        uint
		expectedNums []int
	}{
		{
			period:       3,
			props:        3,
			expectedNums: []int{0, 0, 1, 3, 6, 9, 11, 12, 13, 13, 13, 13},
		},
		{
			period:       3,
			props:        4,
			expectedNums: []int{0, 0, 0, 1, 3, 7, 11, 14, 17, 19, 20, 21, 21},
		},
		{
			period:       3,
			props:        5,
			expectedNums: []int{0, 0, 0, 0, 1, 3, 7, 12, 17, 21, 24, 27, 29, 30, 31, 31},
		},
	}

	for _, tt := range tests {
		for maxHeight := 1; maxHeight <= len(tt.expectedNums); maxHeight++ {
			num := generateNum(tt.props, tt.period, Height(maxHeight))
			if num != tt.expectedNums[maxHeight-1] {
				t.Errorf("generateNum(%d, %d, %d) = %d; want %d",
					tt.props, tt.period, Height(maxHeight), num, tt.expectedNums[maxHeight-1])
			}
		}
	}
}

func TestGenerateNumBall(t *testing.T) {
	// did not verify these, for now just regressions
	tests := []struct {
		period       uint
		expectedNums []int
	}{
		{
			// A000027
			// The positive integers.
			// offset 2
			period:       2,
			expectedNums: []int{2, 3, 4, 5, 6, 7, 8, 9, 10},
		},
		{
			// A002061
			// Central polygonal numbers: a(n) = n^2 - n + 1.
			// offset 2
			period: 3,
			expectedNums: []int{
				3, 7, 13, 21, 31, 43, 57, 73, 91, 111,
				133, 157, 183, 211, 241, 273, 307, 343,
			},
		},
		{
			// A081435
			// Diagonal in array of n-gonal numbers A081422.
			// offset 2
			period:       4,
			expectedNums: []int{5, 18, 46, 95, 171, 280, 428, 621},
		},
		{
			// no match on OEIS
			period:       5,
			expectedNums: []int{7, 43, 157, 421, 931},
		},
	}

	for _, tt := range tests {
		for props := uint(1); props <= uint(len(tt.expectedNums)); props++ {
			maxHeight := Height(props * tt.period)
			num := generateNum(props, tt.period, maxHeight)
			if num != tt.expectedNums[props-1] {
				t.Errorf("generateNum(%d, %d, %d) = %d; want %d", props, tt.period, maxHeight, num, tt.expectedNums[props-1])
			}
		}
	}
}

func TestGenerateMultiplexSequence(t *testing.T) {
	// most of Table 1 from Enumerating (multiplex) juggling sequences
	tt := []struct {
		start, end   multiplexState
		multiplex    uint
		expectedLens []int
	}{
		{
			start:        multiplexState{2},
			end:          multiplexState{2},
			multiplex:    2,
			expectedLens: []int{0, 1, 3, 10, 35},
		},
		{
			start:        multiplexState{1, 1},
			end:          multiplexState{1, 1},
			multiplex:    2,
			expectedLens: []int{0, 1, 3, 11, 40},
		},
		{
			start:        multiplexState{2, 1},
			end:          multiplexState{2, 1},
			multiplex:    2,
			expectedLens: []int{0, 1, 4, 22, 124},
		},
		{
			start:        multiplexState{1, 1, 1},
			end:          multiplexState{1, 1, 1},
			multiplex:    2,
			expectedLens: []int{0, 1, 3, 18, 105},
		},
		{
			start:        multiplexState{2, 2},
			end:          multiplexState{2, 2},
			multiplex:    2,
			expectedLens: []int{0, 1, 3, 21, 162},
		},
		{
			start:        multiplexState{3},
			end:          multiplexState{3},
			multiplex:    3,
			expectedLens: []int{0, 1, 4, 20},
		},
		{
			start:        multiplexState{2, 1},
			end:          multiplexState{2, 1},
			multiplex:    3,
			expectedLens: []int{0, 1, 5, 30},
		},
	}
	for _, tc := range tt {
		t.Run(fmt.Sprintf("start=%v,end=%v,multiplex=%d", tc.start, tc.end, tc.multiplex), func(t *testing.T) {
			for period, expectedLen := range tc.expectedLens {
				t.Run(fmt.Sprintf("period=%d", period), func(t *testing.T) {
					res := GenerateMultiplexSequence(tc.start, tc.end, uint(period), tc.multiplex)
					if len(res) != expectedLen {
						t.Errorf("expected %d multiplex siteswaps, got %d", expectedLen, len(res))
					}
				})
			}
		})
	}
}

// TestGenerateMultiplex checks the number of multiplex juggling sequences
// (rotations counted separately, as GenerateMultiplex currently reports them).
// Expected values are js_{b,m}(n) in the sense of Butler/Choi/Kim/Seo,
// "Enumerating multiplex juggling patterns" (J. Integer Seq. 22 (2019),
// references/butler12.pdf, Theorem 12), computed via the transfer matrices
// A_{b,m} given there. For multiplex=1 this is the classic 4^n - 3^n.
// maxHeight = props*period, so the height bound never excludes patterns.
func TestGenerateMultiplex(t *testing.T) {
	tt := []struct {
		multiplex    uint
		props        uint
		expectedLens []int
	}{
		{
			multiplex:    1,
			props:        3,
			expectedLens: []int{0, 1, 7, 37},
		},
		{
			multiplex:    2,
			props:        2,
			expectedLens: []int{0, 2, 10, 41, 158},
		},
		{
			multiplex:    2,
			props:        3,
			expectedLens: []int{0, 2, 20, 143},
		},
		{
			multiplex:    3,
			props:        3,
			expectedLens: []int{0, 3, 27, 192},
		},
	}
	for _, tc := range tt {
		t.Run(fmt.Sprintf("multiplex=%d,props=%d", tc.multiplex, tc.props), func(t *testing.T) {
			for period, expectedLen := range tc.expectedLens {
				t.Run(fmt.Sprintf("period=%d", period), func(t *testing.T) {
					maxHeight := Height(tc.props * uint(period))
					res := GenerateMultiplex(tc.props, uint(period), maxHeight, tc.multiplex, nil)
					if len(res) != expectedLen {
						t.Errorf("expected %d multiplex siteswaps, got %d", expectedLen, len(res))
					}
				})
			}
		})
	}
}
