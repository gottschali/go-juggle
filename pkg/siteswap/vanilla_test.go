package siteswap

import (
	"cmp"
	"slices"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestIsSingleOrbit(t *testing.T) {
	tests := []struct {
		name string
		want bool
	}{
		{"3", true},    // period 1, one cycle
		{"5", true},    // period 1, one cycle
		{"441", true},  // landing cycle (0 1 2)
		{"522", true},  // landing cycle (0 2 1)
		{"531", false}, // cycles {0,2} and {1}
		{"423", false}, // cycles {0,1} and {2}
		{"22", false},  // two fixed points
		{"33", true},   // landing cycle (0 1)
		{"330", false}, // three fixed points
		{"97531", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := must.OK(NewVanilla(tt.name))(t, "NewVanilla(%q)", tt.name)
			got := s.IsSingleOrbit()
			assert.Equal(t, tt.want, got, "IsSingleOrbit(%q) = %v; want %v", tt.name, got, tt.want)
			// the dumped form carries the same flag
			got = s.Dump().IsSingleOrbit
			assert.Equal(t, tt.want, got, "Dump(%q).IsSingleOrbit = %v; want %v", tt.name, got, tt.want)
		})
	}
}

func TestVanillaSiteswapNormalizeRotation(t *testing.T) {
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
			ok, _ := s.isRotationNormalized()
			require.True(t, ok, "isRotationNormalized() should be true after normalization")
			assert.Equal(t, 0, slices.Compare(s.heights, tt.expected))
		})
	}
}

// TestVanillaSiteswapNormalize checks the canonical form: the shortest
// repeating block, in canonical rotation.
func TestVanillaSiteswapNormalize(t *testing.T) {
	for notation, want := range map[string]string{
		"3":         "3",
		"33":        "3",
		"333":       "3",
		"531":       "531",
		"531531":    "531",
		"5551":      "5551",
		"315315":    "531", // reduced, then rotated
		"144144144": "441",
		"5313":      "5313", // composite, but no repeat
		"53135313":  "5313",
		"504504":    "450",
	} {
		t.Run(notation, func(t *testing.T) {
			s := must.OK(New(notation))(t, "New(%s)", notation)
			assert.Equal(t, want, s.Normalized)
		})
	}
}

func TestVanillaProperties(t *testing.T) {
	g := NewGenerator(3, 5, 7)
	gen := must.OK(g.Generate())(t, "Generate() returned error")
	for _, s := range gen {
		// period == |states|
		assert.Equal(t, len(s.states), s.Period())
		// prime <=> composition is itself
		assert.Equal(t, s.Prime(), len(s.Composition()) == 1)
		assert.NotEmpty(t, s.Composition())
		// excited <=> entry is not empty <=> exit is not empty
		assert.NotEqual(t, !s.Excited(), (len(s.Entry()) != 0))
		entry := s.Entry()
		exit := s.Exit()
		assert.NotEqual(t, !s.Excited(), (len(entry) != 0))
		assert.NotEqual(t, !s.Excited(), (len(exit) != 0))
		// |orbits| == props
		s1, s2 := s.Orbits()
		assert.Len(t, s1, len(s2))
		assert.Len(t, s1, s.Props())

		ground := groundState(uint(s.props))
		ts := TransitionBetween(ground, s.states[0])
		assert.Len(t, ts, len(entry))
		for i, throw := range ts {
			assert.Equal(t, entry[i], throw, "expected entry[%d] = %d to match transition[%d] = %d for %s", i, entry[i], i, throw, s)
		}
		// the general transition algorithm does not necessarily return the same exit as the one in the siteswap
		// ts = TransitionBetween(s.states[0], ground)
		// if len(ts) != len(exit) {
		// 	t.Errorf("expected exit length %d to match transition length %d for %s", len(exit), len(ts), s)
		// }
	}
}

func assertEqualOrbits(t *testing.T, a, b [][]Height) {
	t.Helper()
	if len(a) != len(b) {
		t.Errorf("expected %d orbits, got %d", len(a), len(b))
		return
	}
	slices.SortFunc(a, func(x, y []Height) int {
		return slices.Compare(x, y)
	})
	slices.SortFunc(b, func(x, y []Height) int {
		return slices.Compare(x, y)
	})
	assert.Equal(t, a, b)
}

func TestOrbits(t *testing.T) {
	tests := []struct {
		name string
		// compressed orbit form
		expected [][]Height
	}{
		{
			name:     "3",
			expected: [][]Height{{3}, {3}, {3}},
		},
		{
			name:     "531",
			expected: [][]Height{{5, 1}, {3}, {5, 1}},
		},
		{
			name:     "80",
			expected: [][]Height{{8}, {8}, {8}, {8}},
		},
		{
			name:     "61616",
			expected: [][]Height{{6, 6, 1, 6, 1}, {6, 6, 1, 6, 1}, {6, 6, 1, 6, 1}, {6, 6, 1, 6, 1}},
		},
		{
			name:     "12345",
			expected: [][]Height{{4, 3, 1, 2}, {5}, {4, 3, 1, 2}},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := must.OK(NewVanilla(tt.name))(t, "unexpected parsing err")
			orbs, _ := s.Orbits()
			assertEqualOrbits(t, orbs, tt.expected)
		})
	}
}

func TestComposition(t *testing.T) {
	tests := []struct {
		name string
		// compressed orbit form
		expected []string
	}{
		{
			name:     "3",
			expected: []string{"3"},
		},
		{
			name:     "33",
			expected: []string{"3", "3"},
		},
		{
			name:     "12345",
			expected: []string{"3", "24", "15"},
		},
		{
			name:     "9111912092019300",
			expected: []string{"9111", "9120", "9201", "9300"},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := must.OK(NewVanilla(tt.name))(t, "unexpected parsing err")
			swaps := s.Composition()
			if len(swaps) != len(tt.expected) {
				t.Errorf("expected %d components, got %d", len(tt.expected), len(swaps))
				return
			}
			slices.SortFunc(swaps, func(a, b *VanillaSiteswap) int {
				return slices.Compare(a.heights, b.heights)
			})
			slices.Sort(tt.expected)
			for i, comp := range swaps {
				assert.Equal(t, tt.expected[i], comp.String())
			}
		})
	}
}

func TestInverse(t *testing.T) {
	tt := []struct {
		name        string
		perm        permutation
		inversePerm permutation
		inverse     string
	}{
		{
			name:        "441",
			perm:        permutation([]int{1, 2, 0}),
			inversePerm: permutation([]int{2, 0, 1}),
			inverse:     "441",
		},
		{
			name:        "531",
			perm:        permutation([]int{2, 1, 0}),
			inversePerm: permutation([]int{2, 1, 0}),
			inverse:     "531",
		},
		{
			name:        "3",
			perm:        permutation([]int{0}),
			inversePerm: permutation([]int{0}),
			inverse:     "3",
		},
		{
			name:        "963",
			perm:        permutation([]int{0, 1, 2}),
			inversePerm: permutation([]int{0, 1, 2}),
			inverse:     "369",
		},
		{
			name:        "741",
			perm:        permutation([]int{1, 2, 0}),
			inversePerm: permutation([]int{2, 0, 1}),
			inverse:     "471",
		},
		// from mathematic of juggling p26
		{
			name:        "56414",
			perm:        permutation([]int{0, 2, 1, 4, 3}),
			inversePerm: permutation([]int{0, 2, 1, 4, 3}),
			inverse:     "14645",
		},
	}
	identity := []int{0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10}
	for _, test := range tt {
		t.Run(test.name, func(t *testing.T) {
			s := must.OK(NewVanilla(test.name))(t, "unexpected parsing err")
			perm := s.permutation()
			assert.Equal(t, perm, test.perm)
			inv := perm.inverse()

			applied := inv.apply(perm)
			assert.Equal(t, applied, identity[:len(test.perm)])

			assert.Equal(t, inv, test.inversePerm)
			inverse := s.Inverse()
			assert.Equal(t, inverse.String(), test.inverse)
		})
	}
}

// The Dump().Inverse field is display-facing and should be rotation
// normalized, unlike the raw Inverse() computation tested above.
func TestDumpInverseIsNormalized(t *testing.T) {
	tt := []struct {
		name    string
		inverse string
	}{
		{"441", "441"},
		{"531", "531"},
		{"741", "714"},
		{"56414", "64514"},
	}
	for _, test := range tt {
		t.Run(test.name, func(t *testing.T) {
			s := must.OK(NewVanilla(test.name))(t, "unexpected parsing err")
			got := s.Dump().Inverse
			assert.Equal(t, test.inverse, got)
		})
	}
}

func TestScramblable(t *testing.T) {
	tests := []struct {
		name        string
		scramblable bool
	}{
		{
			name:        "3",
			scramblable: true,
		},
		{
			name:        "33",
			scramblable: true,
		},
		{
			name:        "531",
			scramblable: false,
		},
		{
			name:        "147",
			scramblable: true,
		},
		{
			name:        "1999",
			scramblable: true,
		},
		{
			name:        "12345",
			scramblable: false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := must.OK(NewVanilla(tt.name))(t, "unexpected parsing err")
			assert.Equal(t, tt.scramblable, s.Scramblable())
		})
	}
}

// longComposite builds a long valid 3-ball pattern by joining prime patterns,
// (3^pad 531)^reps, which yields a high period and many repeated states.
func longComposite(pad, reps int) []Height {
	heights := make([]Height, 0, (pad+3)*reps)
	for range reps {
		for range pad {
			heights = append(heights, 3)
		}
		heights = append(heights, 5, 3, 1)
	}
	return heights
}

// TestNormalizeRotationInvariant checks that normalization picks the same
// representative no matter which rotation of the pattern it starts from,
// and that the result is a fixed point of normalization.
func TestNormalizeRotationInvariant(t *testing.T) {
	patterns := [][]Height{
		{5, 0, 4},
		{4, 1, 4},
		{1, 2, 3, 4, 5},
		{2, 0, 1, 1, 2, 0},
		{3, 3, 3},
		{5, 3, 1, 5, 3, 1},
		longComposite(5, 4),
	}
	for _, heights := range patterns {
		want := Vanilla(heights...).normalizeRotation()
		for i := range heights {
			got := Vanilla(rotated(heights, i)...).normalizeRotation()
			assert.Equal(t, want.heights, got.heights)
			ok, _ := got.isRotationNormalized()
			assert.True(t, ok, "isRotationNormalized() = false after normalizing rotation %d of %v", i, heights)
		}
	}
}

// naiveRotationNormalizedIndex is the previous O(n^2) implementation of
// isRotationNormalized, kept as a reference: smallest state wins, ties are
// broken by the lexicographically largest heights rotation.
func naiveRotationNormalizedIndex(s *VanillaSiteswap) int {
	states := slices.Collect(s.vanillaStates())
	minState := states[0]
	minIndex := 0
	for i := 1; i < s.Period(); i++ {
		switch cmp.Compare(states[i], minState) {
		case 0:
			if slices.Compare(rotated(s.heights, i), rotated(s.heights, minIndex)) > 0 {
				minState = states[i]
				minIndex = i
			}
		case -1:
			minState = states[i]
			minIndex = i
		}
	}
	return minIndex
}

// TestIsRotationNormalizedMatchesNaive checks the O(n) implementation against
// the previous exhaustive one on all rotations of all generated patterns.
func TestIsRotationNormalizedMatchesNaive(t *testing.T) {
	g := NewGenerator(4, 6, 7)
	gen := must.OK(g.Generate())(t, "Generate() returned error")
	patterns := make([][]Height, 0, len(gen))
	for _, s := range gen {
		patterns = append(patterns, s.heights)
	}
	patterns = append(patterns, longComposite(5, 4), longComposite(1, 10))
	for _, heights := range patterns {
		for i := range heights {
			s := Vanilla(rotated(heights, i)...)
			want := naiveRotationNormalizedIndex(s)
			_, got := s.isRotationNormalized()
			require.Equal(t, want, got, "isRotationNormalized(%v) index = %d; want %d", s.heights, got, want)
		}
	}
}
