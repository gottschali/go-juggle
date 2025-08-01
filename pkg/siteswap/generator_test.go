package siteswap

import (
	"fmt"
	"testing"

	"golang.org/x/exp/slices"
)

func TestGenerateVanilla(t *testing.T) {
	tests := []struct {
		props     uint
		period    uint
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
				Vanilla(5, 0, 4),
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
				Vanilla(5, 0, 4),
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
			res, err := Generate(tt.props, tt.period, tt.maxHeight)
			if err != nil {
				t.Logf("Generate(%d, %d, %d) returned error: %v", tt.props, tt.period, tt.maxHeight, err)
			}
			if slices.CompareFunc(res, tt.expected, compareVanilla) != 0 {
				t.Errorf("expected siteswaps %v generated: %v", tt.expected, res)
			}
			expectedCount := generateNum(tt.props, tt.period, tt.maxHeight)
			if len(res) != expectedCount {
				t.Errorf("expected %d siteswaps, got %d", expectedCount, len(res))
			}
		})
	}
}

func Test_generateNum(t *testing.T) {
	tests := []struct {
		props        uint
		expectedNums []int
	}{
		{
			props: 1,
			// For periods 1, 2, ..
			// A008965
			// Number of necklaces of sets of beads containing a total of n beads.
			expectedNums: []int{1, 2, 3, 5, 7, 13, 19, 35, 59, 107, 187, 351, 631,
				1181, 2191, 4115, 7711, 14601, 27595, 52487, 99879, 190745, 364723,
				// 699251, 1342183, 2581427, 4971067, 9587579, 18512791, 35792567, 69273667,
				// 134219795, 260301175, 505294127, 981706831, 1908881899, 3714566311, 7233642929,
			},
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

	// Now test for a fixed period, varying the number of balls (props)
	period := uint(3)
	// Central polygonal numbers: a(n) = n^2 - n + 1.
	// https://oeis.org/A002061
	expectedNumsForPeriod3 := []int{
		3, 7, 13, 21, 31, 43, 57, 73, 91, 111,
	}
	for props := uint(1); int(props) <= len(expectedNumsForPeriod3); props++ {
		maxHeight := Height(props * period)
		num := generateNum(props, period, maxHeight)
		if num != expectedNumsForPeriod3[props-1] {
			t.Errorf("generateNum(%d, %d, %d) = %d; want %d", props, period, maxHeight, num, expectedNumsForPeriod3[props-1])
		}
	}
}
