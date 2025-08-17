package siteswap

import (
	"fmt"
	"iter"
	"slices"
	"testing"
)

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
			if !StatesEqual(tc.state, tc.state) {
				t.Errorf("vanillaState(%d).Equal(Clone()) = false, want true", tc.state)
			}
			if !StatesEqual(tc.state.Normalize(), tc.state) {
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
		{"0", SimpleThrows(), "0"},
		{"01", SimpleThrows(), "1"},
		{"011", SimpleThrows(), "11"},
		{"0101", SimpleThrows(), "101"},
		{"", SimpleThrows(), "0"},
		// Single valid throw
		{"1", SimpleThrows(1), "1"},
		{"1", SimpleThrows(2), "01"},
		{"1", SimpleThrows(4), "0001"},
		{"11", SimpleThrows(2), "11"},
		{"11", SimpleThrows(3), "101"},
		{"101", SimpleThrows(1), "11"},
		{"101", SimpleThrows(3), "011"},
		// Throw with height 0, head is 0
		{"0", SimpleThrows(0), "0"},
		{"01", SimpleThrows(0), "1"},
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
		{"1", SimpleThrows(), "0"},
		{"11", SimpleThrows(), "1"},
		{"101", SimpleThrows(), "01"},
		// Multiple throws not allowed
		{"1", SimpleThrows(1, 2), ""},
		{"1", SimpleThrows(0, 0), ""},
		{"1", SimpleThrows(1, 0), ""},
		// Throw with height 0, head is 1
		{"1", SimpleThrows(0), ""},
		// Throw with height > 0, head is 0
		{"0", SimpleThrows(1), ""},
		{"", SimpleThrows(1), ""},
		{"01111", SimpleThrows(10), ""},
		// Landing site is occupied
		{"11", SimpleThrows(1), ""},
		{"11", SimpleThrows(1), ""},
		{"101", SimpleThrows(2), ""},
		{"101010", SimpleThrows(4), ""},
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
		{multiplexState{0, 1, 2}, SimpleThrows(), multiplexState{1, 2}, false},
		{multiplexState{0, 0, 0}, SimpleThrows(0), multiplexState{0}, false},
		// Single throw, head is 1
		{multiplexState{1, 0, 0}, SimpleThrows(2), multiplexState{0, 1}, false},
		{multiplexState{2, 0, 0}, SimpleThrows(1, 3), multiplexState{1, 0, 1}, false},
		{multiplexState{3, 0, 0, 0}, SimpleThrows(1, 2, 4), multiplexState{1, 1, 0, 1}, false},
		// Throws with zero height are ignored
		{multiplexState{2, 0, 0}, SimpleThrows(0, 2, 3), multiplexState{0, 1, 1}, false},
		{multiplexState{2, 0, 0}, SimpleThrows(0, 2, 2), multiplexState{0, 2, 0}, false},
	}

	invalidCases := []testCase{
		// No throws, head is not 0
		{multiplexState{1, 0, 0}, SimpleThrows(), nil, true},
		{multiplexState{2, 0, 0}, SimpleThrows(), nil, true},
		// Not enough throws for head
		{multiplexState{2, 0, 0}, SimpleThrows(1), nil, true},
		{multiplexState{1, 0, 0}, SimpleThrows(0), nil, true},
		{multiplexState{2, 1, 0}, SimpleThrows(2), nil, true},
		{multiplexState{2, 1, 0}, SimpleThrows(0, 2), nil, true},
		{multiplexState{3, 1, 0}, SimpleThrows(3, 3), nil, true},
		// too many throws
		{multiplexState{1, 1, 0}, SimpleThrows(3, 3, 3), nil, true},
		{multiplexState{0, 1, 0}, SimpleThrows(3), nil, true},
	}

	for _, tc := range validCases {
		t.Run("valid_"+tc.start.String(), func(t *testing.T) {
			got, err := tc.start.Transition(tc.throws...)
			if err != nil {
				t.Fatalf("Transition(%v, %v) error: %v", tc.start, tc.throws, err)
			}
			if !StatesEqual(got, tc.expected) {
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

// only as an entry point
func Test_randomWalk(t *testing.T) {
	ground := groundState(5)
	t.Logf("%-4d %v\n", 4, ground)
	i := 0
	lastStart := i
	heights := []Height{}
	for v := range ground.RandomWalk(7) {
		if i > 100 {
			break
		}
		t.Logf("%-4d %v\n", v.height, v.state)
		heights = append(heights, v.height)
		if StatesEqual(ground, v.state) {
			s := Vanilla(heights[lastStart:]...)
			t.Logf("%-4s %v\n", "", s)
			lastStart = i + 1
		}
		i++
	}
}

func TestEnumerateStatesLength(t *testing.T) {
	// checks that enumerate states returns the expected number of states
	for p := 0; p < 5; p++ {
		for h := p; h < 5; h++ {
			states := slices.Collect(EnumerateStates(p, Height(h)))
			numStates := len(states)
			n := choose(h, p)
			if numStates != n {
				t.Errorf("Enumerate(%d, %d) = %d, want %d", p, h, numStates, n)
				for i, s := range states {
					t.Logf("State %d: %s", i, s)
				}
			}
			t.Logf("Enumerate(%d, %d) = %d states", p, h, numStates)
		}
	}
}

func BenchmarkEnumerateStatesComparison(b *testing.B) {
	sizes := []int{10, 50, 100}
	props := []int{3, 5, 10}
	results := make(map[string]float64)
	for _, size := range sizes {
		for _, prop := range props {
			for _, method := range []struct {
				name string
				fn   func(int) iter.Seq[vanillaState]
			}{
				{"brute_force", enumerateStatesBruteForce},
				{"bitwise", enumerateStatesBitwise},
			} {
				b.Run(
					fmt.Sprintf("%s_%d_%d", method.name, size, prop),
					func(b *testing.B) {
						b.ResetTimer()
						for b.Loop() {
							j := 0
							for range method.fn(prop) {
								if j > size {
									break
								}
								j++
							}
						}
						results[fmt.Sprintf("%s_%d_%d", method.name, size, prop)] = float64(b.Elapsed().Nanoseconds()) / float64(b.N)
					},
				)
			}
		}
	}

	// Print summary table
	b.Log("\nBenchmark Results Table:")
	b.Log("Method\t\tSize\tProps\tAvg ns/op")
	for _, size := range sizes {
		for _, prop := range props {
			bruteKey := fmt.Sprintf("brute_force_%d_%d", size, prop)
			bitwiseKey := fmt.Sprintf("bitwise_%d_%d", size, prop)
			b.Logf("brute_force\t%d\t%d\t%.0f", size, prop, results[bruteKey])
			b.Logf("bitwise    \t%d\t%d\t%.0f", size, prop, results[bitwiseKey])
		}
	}
}

func TestPrevious(t *testing.T) {
	tests := []struct {
		state            vanillaState
		maxHeight        int
		expectedPrevious []string
	}{
		{
			state:            vanillaState(0b111),
			maxHeight:        5,
			expectedPrevious: []string{"0111", "1011", "1101", "111"},
		},
		{
			state:            vanillaState(0b10011),
			maxHeight:        5,
			expectedPrevious: []string{"111"},
		},
		{
			state:            vanillaState(0b1110),
			maxHeight:        5,
			expectedPrevious: []string{"00111", "10011", "10101", "1011"},
		},
		{
			state:            vanillaState(0b11100),
			maxHeight:        5,
			expectedPrevious: []string{"10011"},
		},
		{
			state:            vanillaState(0b11001),
			maxHeight:        5,
			expectedPrevious: []string{"11001"},
		},
	}

	for _, tc := range tests {
		t.Run(fmt.Sprintf("state_%s", tc.state.String()), func(t *testing.T) {
			previousStates := tc.state.PreviousStates(Height(tc.maxHeight))
			if len(previousStates) != len(tc.expectedPrevious) {
				t.Errorf("Expected %d previous states, got %d for state %s",
					len(tc.expectedPrevious), len(previousStates), tc.state.String())
				for i, prev := range previousStates {
					t.Logf("Previous state %d: %s", i, prev.state.String())
				}
			}
			for i, prev := range previousStates {
				if i >= len(tc.expectedPrevious) {
					break
				}
				if prev.state.String() != tc.expectedPrevious[i] {
					t.Errorf("Expected previous state %d to be %s, got %s", i, tc.expectedPrevious[i], prev.state.String())
				}
			}
		})
	}
}

func TestTransitionBetween(t *testing.T) {
	tests := []struct {
		from     string
		to       string
		expected []Throw
	}{
		{"111", "1011", SimpleThrows(4, 4)},
		{"111", "1101", SimpleThrows(4)},
		{"111", "0111", SimpleThrows(4, 4, 4)},
		{"111", "111", SimpleThrows()},
		{"10011", "111", SimpleThrows(5, 0, 0)},
		{"111", "00111", SimpleThrows(5, 5, 5)},
	}

	for _, tt := range tests {
		t.Run(fmt.Sprintf("%s_to_%s", tt.from, tt.to), func(t *testing.T) {
			from, err := NewVanillaState(tt.from)
			if err != nil {
				t.Fatalf("NewVanillaState(%q) error: %v", tt.from, err)
			}
			to, err := NewVanillaState(tt.to)
			if err != nil {
				t.Fatalf("NewVanillaState(%q) error: %v", tt.to, err)
			}
			got := TransitionBetween(from, to)
			if len(got) != len(tt.expected) {
				t.Errorf("Expected %d throws, got %d", len(tt.expected), len(got))
			}
			for i, throw := range got {
				if i >= len(tt.expected) {
					break
				}
				if throw != tt.expected[i] {
					t.Errorf("Expected throw %d to be %d, got %d", i, tt.expected[i], throw)
				}
			}
		})
	}
}

func Test_siteswapdiagram(_ *testing.T) {
	diagram, _ := Diagram(3, 5)
	fmt.Println(diagram)
}
