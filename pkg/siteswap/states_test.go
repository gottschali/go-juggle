package siteswap

import (
	"slices"
	"testing"
)

func TestStates(t *testing.T) {
	tt := []struct {
		input    string
		expected []multiplexState
	}{
		{"3", []multiplexState{{1, 1, 1}}},
		{"51", []multiplexState{{1, 1, 0, 1}, {1, 0, 1, 0, 1}}},
		{"441", []multiplexState{{1, 1, 1}, {1, 1, 0, 1}, {1, 0, 1, 1}}},
		{"561", []multiplexState{{1, 1, 1, 0, 1}, {1, 1, 0, 1, 1}, {1, 0, 1, 1, 0, 1}}},
		{"741", []multiplexState{{1, 1, 1, 0, 1}, {1, 1, 0, 1, 0, 0, 1}, {1, 0, 1, 1, 0, 1}}},
		{"723", []multiplexState{{1, 1, 1, 0, 1}, {1, 1, 0, 1, 0, 0, 1}, {1, 1, 1, 0, 0, 1}}},
		{"753", []multiplexState{{1, 1, 1, 1, 1}, {1, 1, 1, 1, 0, 0, 1}, {1, 1, 1, 0, 1, 1}}},
	}

	for _, tc := range tt {
		t.Run("", func(t *testing.T) {
			siteswap, err := New(tc.input)
			if err != nil {
				t.Fatalf("New(%q) returned error: %v", tc.input, err)
			}
			vanilla := siteswap.(*vanillaSiteswap)
			initial := vanilla.initializeState()
			got, err := vanilla.iterate(initial)
			if err != nil {
				t.Fatalf("iterate(%q) returned error: %v", tc.input, err)
			}
			if !initial.Equal(tc.expected[0]) {
				t.Errorf("initialState(%v) = %v, want %v", tc.input, initial, tc.expected[0])
			}
			if !slices.EqualFunc(tc.expected, got, func(a multiplexState, b State) bool {
				return a.Equal(b)
			}) {
				t.Errorf("iterate(%v) = %v, want %v", tc.input, got, tc.expected)
			}
		})
	}
}

func TestVanillaStates(t *testing.T) {
	tt := []struct {
		state    vanillaState
		expected string
	}{
		{0, "0"},
		{1, "1"},
		{2, "01"},
		{3, "11"},
		{4, "001"},
		{5, "101"},
		{6, "011"},
		{7, "111"},
	}

	for _, tc := range tt {
		t.Run("", func(t *testing.T) {
			if got := tc.state.String(); got != tc.expected {
				t.Errorf("vanillaState(%d).String() = %q, want %q", tc.state, got, tc.expected)
			}
			if !tc.state.Equal(tc.state.Clone()) {
				t.Errorf("vanillaState(%d).Equal(Clone()) = false, want true", tc.state)
			}
			if !tc.state.Normalize().Equal(tc.state) {
				t.Errorf("vanillaState(%d).Normalize() = %v, want %v", tc.state, tc.state.Normalize(), tc.state)
			}
		})
	}
}
