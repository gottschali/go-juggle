package siteswap

import (
	"testing"
)

func TestVanillaSiteswap_normalizeRotation(t *testing.T) {
	tests := []struct {
		name     string
		heights  []Height
		expected []Height
	}{
		{
			name:     "Already normalized",
			heights:  []Height{5, 0, 4},
			expected: []Height{5, 0, 4},
		},
		{
			name:     "Needs rotation",
			heights:  []Height{4, 5, 0},
			expected: []Height{5, 0, 4},
		},
		{
			name:     "trivial 3",
			heights:  []Height{3},
			expected: []Height{3},
		},
		{
			name:     "empty",
			heights:  []Height{},
			expected: []Height{},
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
			name:     "Two elements, needs rotation",
			heights:  []Height{1, 5},
			expected: []Height{5, 1},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := Vanilla(tt.heights...)
			s.normalizeRotation()
			if len(s.heights) != len(tt.expected) {
				t.Fatalf("expected length %d, got %d", len(tt.expected), len(s.heights))
			}
			if ok, _ := s.isRotationNormalized(); !ok {
				t.Fatal("isRotationNormalized() should be true after normalization")
			}
			for i := range tt.expected {
				if s.heights[i] != tt.expected[i] {
					t.Errorf("at index %d: expected %d, got %d", i, tt.expected[i], s.heights[i])
				}
			}
		})
	}
}
