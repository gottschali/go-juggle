package siteswap

import (
	"slices"
	"testing"
)

func vanillaStates(strs ...string) []State {
	res := make([]State, len(strs))
	for i, s := range strs {
		st, err := NewVanillaState(s)
		if err != nil {
			panic(err)
		}
		res[i] = st
	}
	return res
}

func multiplexStates(states ...string) []State {
	res := make([]State, len(states))
	for i, s := range states {
		st, err := NewMultiplexState(s)
		if err != nil {
			panic(err)
		}
		res[i] = st
	}
	return res
}

func TestStates(t *testing.T) {
	tt := []struct {
		input    string
		expected []State
	}{
		{"3", vanillaStates("111")},
		{"51", vanillaStates("1101", "10101")},
		{"441", vanillaStates("111", "1101", "1011")},
		{"561", vanillaStates("11101", "11011", "101101")},
		{"741", vanillaStates("11101", "1101001", "101101")},
		{"723", vanillaStates("11101", "1101001", "111001")},
		// multiplex cases, keep as multiplexState
		{"753", multiplexStates(
			"11111",
			"1111001",
			"111011",
		)},
		{"[33]33", multiplexStates(
			"211",
			"112",
			"121",
		)},
		{"[55]", multiplexStates(
			"22222",
		)},
		{"[333]", multiplexStates(
			"333",
		)},
		{"[53]22", multiplexStates(
			"211",
			"11101",
			"1201",
		)},
		{"[43]23", multiplexStates(
			"211",
			"1111",
			"121",
		)},
		{"[54][22]2", multiplexStates(
			"2210",
			"21011",
			"1211",
		)},
	}

	for _, tc := range tt {
		t.Run("", func(t *testing.T) {
			siteswap, err := New(tc.input)
			if err != nil {
				t.Fatalf("New(%q) returned error: %v", tc.input, err)
			}
			var initial State
			var got []State
			switch s := siteswap.(type) {
			case *vanillaSiteswap:
				initial = s.initializeState()
				got, err = s.iterate(initial)
				if err != nil {
					t.Fatalf("iterate(%q) returned error: %v", tc.input, err)
				}
			case *OldSiteswap:
				initial = s.initializeState()
				got, err = s.iterate(initial)
				if err != nil {
					t.Fatalf("iterate(%q) returned error: %v", tc.input, err)
				}
			default:
				t.Fatalf("unsupported siteswap type: %T", siteswap)
			}
			if !initial.Equal(tc.expected[0]) {
				t.Errorf("initialState(%v) = %v, want %v", tc.input, initial, tc.expected[0])
			}
			if !slices.EqualFunc(tc.expected, got, func(a State, b State) bool {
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
			gotState, err := NewVanillaState(tc.state.String())
			if err != nil {
				t.Errorf("NewVanillaState(%q) returned error: %v", tc.state.String(), err)
			} else if gotState != tc.state {
				t.Errorf("NewVanillaState(%q) = %v, want %v", tc.state.String(), gotState, tc.state)
			}
		})
	}

	t.Run("NewVanillaState invalid inputs", func(t *testing.T) {
		invalidInputs := []string{"x", "-", "?", "2", "109"}
		for _, input := range invalidInputs {
			_, err := NewVanillaState(input)
			if err == nil {
				t.Errorf("NewVanillaState(%q) should fail, but got no error", input)
			}
		}
	})

	t.Run("NewVanillaState valid inputs", func(t *testing.T) {
		validCases := []struct {
			input    string
			expected vanillaState
		}{
			{"", 0},
			{"0", 0},
			{"1", 1},
			{"10", 1},
			{"000", 0},
			{"10000", 1},
		}
		for _, tc := range validCases {
			got, err := NewVanillaState(tc.input)
			if err != nil {
				t.Errorf("NewVanillaState(%q) returned error: %v", tc.input, err)
			}
			if got != tc.expected {
				t.Errorf("NewVanillaState(%q) = %v, want %v", tc.input, got, tc.expected)
			}
		}
	})
}

func TestVanillaSiteswapTransition(t *testing.T) {
	type testCase struct {
		start    string
		throws   []Throw
		expected string
	}

	validCases := []testCase{
		// No throws, head 0
		{"0", []Throw{}, "0"},
		{"01", []Throw{}, "1"},
		{"011", []Throw{}, "11"},
		{"0101", []Throw{}, "101"},
		{"", []Throw{}, "0"},
		// Single valid throw
		{"1", []Throw{{height: 1}}, "1"},
		{"1", []Throw{{height: 2}}, "01"},
		{"1", []Throw{{height: 4}}, "0001"},
		{"11", []Throw{{height: 2}}, "11"},
		{"11", []Throw{{height: 3}}, "101"},
		{"101", []Throw{{height: 1}}, "11"},
		{"101", []Throw{{height: 3}}, "011"},
		// Throw with height 0, head is 0
		{"0", []Throw{{height: 0}}, "0"},
		{"01", []Throw{{height: 0}}, "1"},
	}

	for _, tc := range validCases {
		t.Run("valid_"+tc.start, func(t *testing.T) {
			startState, err := NewVanillaState(tc.start)
			if err != nil {
				t.Fatalf("NewVanillaState(%q) error: %v", tc.start, err)
			}
			gotState, err := startState.Transition(tc.throws...)
			if err != nil {
				t.Fatalf("Transition(%q, %v) error: %v", tc.start, tc.throws, err)
			}
			if gotState.String() != tc.expected {
				t.Errorf("Transition(%q, %v) = %q, want %q", tc.start, tc.throws, gotState.String(), tc.expected)
			}
		})
	}

	invalidCases := []testCase{
		// No throws, head 0
		{"1", []Throw{}, "0"},
		{"11", []Throw{}, "1"},
		{"101", []Throw{}, "01"},
		// Multiple throws not allowed
		{"1", []Throw{{height: 1}, {height: 2}}, ""},
		{"1", []Throw{{height: 0}, {height: 0}}, ""},
		{"1", []Throw{{height: 1}, {height: 0}}, ""},
		// Throw with height 0, head is 1
		{"1", []Throw{{height: 0}}, ""},
		// Throw with height > 0, head is 0
		{"0", []Throw{{height: 1}}, ""},
		{"", []Throw{{height: 1}}, ""},
		{"01111", []Throw{{height: 10}}, ""},
		// Landing site is occupied
		{"11", []Throw{{height: 1}}, ""},
		{"11", []Throw{{height: 1}}, ""},
		{"101", []Throw{{height: 2}}, ""},
		{"101010", []Throw{{height: 4}}, ""},
	}

	for _, tc := range invalidCases {
		t.Run("invalid_"+tc.start, func(t *testing.T) {
			startState, err := NewVanillaState(tc.start)
			if err != nil {
				t.Fatalf("NewVanillaState(%q) error: %v", tc.start, err)
			}
			_, err = startState.Transition(tc.throws...)
			if err == nil {
				t.Errorf("Transition(%q, %v) should fail, but got no error", tc.start, tc.throws)
			}
		})
	}
}

func TestMultiplexStateTransition(t *testing.T) {
	type testCase struct {
		start    multiplexState
		throws   []Throw
		expected multiplexState
		wantErr  bool
	}

	validCases := []testCase{
		// No throws, head is 0
		{multiplexState{0, 1, 2}, []Throw{}, multiplexState{1, 2}, false},
		{multiplexState{0, 0, 0}, []Throw{{height: 0}}, multiplexState{0}, false},
		// Single throw, head is 1
		{multiplexState{1, 0, 0}, []Throw{{height: 2}}, multiplexState{0, 1}, false},
		{multiplexState{2, 0, 0}, []Throw{{height: 1}, {height: 3}}, multiplexState{1, 0, 1}, false},
		{multiplexState{3, 0, 0, 0}, []Throw{{height: 1}, {height: 2}, {height: 4}}, multiplexState{1, 1, 0, 1}, false},
		// Throws with zero height are ignored
		{multiplexState{2, 0, 0}, []Throw{{height: 0}, {height: 2}, {height: 3}}, multiplexState{0, 1, 1}, false},
		{multiplexState{2, 0, 0}, []Throw{{height: 0}, {height: 2}, {height: 2}}, multiplexState{0, 2, 0}, false},
	}

	invalidCases := []testCase{
		// No throws, head is not 0
		{multiplexState{1, 0, 0}, []Throw{}, nil, true},
		{multiplexState{2, 0, 0}, []Throw{}, nil, true},
		// Not enough throws for head
		{multiplexState{2, 0, 0}, []Throw{{height: 1}}, nil, true},
		{multiplexState{1, 0, 0}, []Throw{{height: 0}}, nil, true},
		{multiplexState{2, 1, 0}, []Throw{{height: 2}}, nil, true},
		{multiplexState{2, 1, 0}, []Throw{{height: 0}, {height: 2}}, nil, true},
		{multiplexState{3, 1, 0}, []Throw{{height: 3}, {height: 3}}, nil, true},
		// too many throws
		{multiplexState{1, 1, 0}, []Throw{{height: 3}, {height: 3}, {height: 3}}, nil, true},
		{multiplexState{0, 1, 0}, []Throw{{height: 3}}, nil, true},
	}

	for _, tc := range validCases {
		t.Run("valid_"+tc.start.String(), func(t *testing.T) {
			got, err := tc.start.Transition(tc.throws...)
			if err != nil {
				t.Fatalf("Transition(%v, %v) error: %v", tc.start, tc.throws, err)
			}
			if !got.Equal(tc.expected) {
				t.Errorf("Transition(%v, %v) = %v, want %v", tc.start, tc.throws, got, tc.expected)
			}
		})
	}

	for _, tc := range invalidCases {
		t.Run("invalid_"+tc.start.String(), func(t *testing.T) {
			_, err := tc.start.Transition(tc.throws...)
			if tc.wantErr && err == nil {
				t.Errorf("Transition(%v, %v) should fail, but got no error", tc.start, tc.throws)
			}
			if !tc.wantErr && err != nil {
				t.Errorf("Transition(%v, %v) unexpected error: %v", tc.start, tc.throws, err)
			}
		})
	}
}

func TestStateProps(t *testing.T) {
	vanillaCases := []struct {
		input    string
		expected int
	}{
		{"0", 0},
		{"1", 1},
		{"01", 1},
		{"11", 2},
		{"001", 1},
		{"101", 2},
		{"011", 2},
		{"111", 3},
		{"1111", 4},
		{"11111111", 8},
	}

	for _, tc := range vanillaCases {
		t.Run("vanilla_"+tc.input, func(t *testing.T) {
			state, err := NewVanillaState(tc.input)
			if err != nil {
				t.Fatalf("NewVanillaState(%q) error: %v", tc.input, err)
			}
			if got := state.Props(); got != tc.expected {
				t.Errorf("vanillaState(%q).Props() = %d, want %d", tc.input, got, tc.expected)
			}
		})
	}

	multiplexCases := []struct {
		state    multiplexState
		expected int
	}{
		{multiplexState{}, 0},
		{multiplexState{0, 0, 0}, 0},
		{multiplexState{1, 0, 0}, 1},
		{multiplexState{1, 2, 3}, 6},
		{multiplexState{2, 2, 2, 2}, 8},
		{multiplexState{5, 0, 1}, 6},
	}

	for _, tc := range multiplexCases {
		t.Run("multiplex_"+tc.state.String(), func(t *testing.T) {
			if got := tc.state.Props(); got != tc.expected {
				t.Errorf("multiplexState(%v).Props() = %d, want %d", tc.state, got, tc.expected)
			}
		})
	}
}
