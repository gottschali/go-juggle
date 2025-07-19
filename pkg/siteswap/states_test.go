package siteswap

import (
	"slices"
	"testing"
)

func Test_States(t *testing.T) {
	tt := []struct {
		input    string
		expected []state
	}{
		{"3", []state{{1, 1, 1}}},
		{"51", []state{{1, 1, 0, 1}, {1, 0, 1, 0, 1}}},
		{"441", []state{{1, 1, 1}, {1, 1, 0, 1}, {1, 0, 1, 1}}},
		{"561", []state{{1, 1, 1, 0, 1}, {1, 1, 0, 1, 1}, {1, 0, 1, 1, 0, 1}}},
		{"741", []state{{1, 1, 1, 0, 1}, {1, 1, 0, 1, 0, 0, 1}, {1, 0, 1, 1, 0, 1}}},
		{"723", []state{{1, 1, 1, 0, 1}, {1, 1, 0, 1, 0, 0, 1}, {1, 1, 1, 0, 0, 1}}},
		{"753", []state{{1, 1, 1, 1, 1}, {1, 1, 1, 1, 0, 0, 1}, {1, 1, 1, 0, 1, 1}}},
	}

	for _, tc := range tt {
		t.Run("", func(t *testing.T) {
			siteswap, err := New(tc.input)
			if err != nil {
				t.Fatalf("New(%q) returned error: %v", tc.input, err)
			}
			initial := initializeVanillaState(siteswap.(*vanillaSiteswap))
			got, err := initial.iterate(siteswap.(*vanillaSiteswap))
			if err != nil {
				t.Fatalf("iterate(%q) returned error: %v", tc.input, err)
			}
			if !initial.Equal(tc.expected[0]) {
				t.Errorf("initialState(%v) = %v, want %v", tc.input, initial, tc.expected[0])
			}
			if !slices.EqualFunc(tc.expected, got, func(a, b state) bool {
				return a.Equal(b)
			}) {
				t.Errorf("iterate(%v) = %v, want %v", tc.input, got, tc.expected)
			}
		})
	}
}
