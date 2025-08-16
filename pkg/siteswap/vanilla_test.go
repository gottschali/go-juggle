package siteswap

import (
	"slices"
	"testing"
)

func TestVanillaSiteswap_normalizeRotation(t *testing.T) {
	tests := []struct {
		name     string
		heights  []Height
		expected []Height
	}{
		{
			name:     "Needs rotation",
			heights:  []Height{5, 0, 4},
			expected: []Height{4, 5, 0},
		},
		{
			name:     "Already normalized",
			heights:  []Height{4, 5, 0},
			expected: []Height{4, 5, 0},
		},
		{
			name:     "trivial 3",
			heights:  []Height{3},
			expected: []Height{3},
		},
		{
			name:     "441",
			heights:  []Height{1, 4, 4},
			expected: []Height{4, 4, 1},
		},
		{
			name:     "441",
			heights:  []Height{4, 1, 4},
			expected: []Height{4, 4, 1},
		},
		{
			name:     "561",
			heights:  []Height{6, 1, 5},
			expected: []Height{5, 6, 1},
		},
		{
			name: "12345",
			// has two tied minimal states, prefers one with larger height
			heights:  []Height{1, 2, 3, 4, 5},
			expected: []Height{4, 5, 1, 2, 3},
		},
		{
			name:     "Two elements, needs rotation",
			heights:  []Height{1, 5},
			expected: []Height{5, 1},
		},
		{
			name:     "",
			heights:  []Height{2, 0, 1, 1, 2, 0},
			expected: []Height{2, 0, 2, 0, 1, 1},
		},
		{
			name:     "",
			heights:  []Height{2, 0, 2, 0, 1, 1},
			expected: []Height{2, 0, 2, 0, 1, 1},
		},
		{
			name:     "",
			heights:  []Height{3, 4, 2},
			expected: []Height{4, 2, 3},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := Vanilla(tt.heights...)
			s = s.normalizeRotation()
			// if ok, _ := s.isRotationNormalized(); !ok {
			// 	t.Fatal("isRotationNormalized() should be true after normalization")
			// }
			if slices.Compare(s.heights, tt.expected) != 0 {
				t.Errorf("expected heights %v, got %v", tt.expected, s.heights)
			}
		})
	}
}
