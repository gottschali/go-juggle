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

// throwFrom is the state after throwing h from st, and whether the throw
// can be made: a 0 from an empty beat, anything else from a full one,
// landing where no other prop does.
func throwFrom(st VanillaState, h Height) (VanillaState, bool) {
	if h == 0 {
		return st >> 1, st&1 == 0
	}
	landing := VanillaState(1) << (h - 1)
	next := st >> 1
	return next | landing, st&1 == 1 && next&landing == 0
}

// shortestTransition is the fewest throws from a to b: k throws can do it
// exactly when every prop of a still in the air after k beats lands where
// one of b's does.
func shortestTransition(a, b VanillaState) int {
	k := 0
	for (a>>k)&^b != 0 {
		k++
	}
	return k
}

// TestVanillaProperties checks what holds for every valid pattern, on every
// one of up to 5 beats with heights 0 to 6.
func TestVanillaProperties(t *testing.T) {
	eachVanilla(func(s *VanillaSiteswap) {
		if s.Validate() != nil {
			return
		}
		assert.Len(t, s.states, s.Period())
		// prime <=> composition is itself
		assert.Equal(t, s.Prime(), len(s.Composition()) == 1, "%s", s)
		// the site orbits are the cycles of the landing permutation, a gap
		// (0) being a cycle of no throw
		gaps := len(slices.DeleteFunc(slices.Clone(s.heights), func(h Height) bool { return h != 0 }))
		assert.Len(t, s.Dump().SiteOrbits, landingCyclesOf(s)-gaps, "%s", s)

		// a ground pattern is started where it passes through the ground
		// state; an excited one is entered from it and left back to it, each
		// in as few throws as can
		if !s.Excited() {
			assert.Empty(t, s.Entry(), "%s", s)
			assert.Empty(t, s.Exit(), "%s", s)
			return
		}
		ground, start := groundState(uint(s.props)), s.states[0]
		for _, way := range []struct {
			name     string
			throws   []Height
			from, to VanillaState
		}{{"entry", s.Entry(), ground, start}, {"exit", s.Exit(), start, ground}} {
			st, ok := way.from, true
			for _, h := range way.throws {
				if st, ok = throwFrom(st, h); !ok {
					break
				}
			}
			require.True(t, ok && st == way.to, "%s: %s %v does not lead from %v to %v", s, way.name, way.throws, way.from, way.to)
			assert.Len(t, way.throws, shortestTransition(way.from, way.to), "%s: %s %v is not the shortest", s, way.name, way.throws)
		}
	})
}

func TestSiteOrbits(t *testing.T) {
	tests := []struct {
		name     string
		expected []string
	}{
		{"3", []string{"3"}},
		// the 5 and the 1 share an orbit, the 3 has its own
		{"531", []string{"51", "3"}},
		{"80", []string{"8"}},
		// one orbit, written from its highest rotation
		{"61616", []string{"66161"}},
		{"12345", []string{"4312", "5"}},
		// 741: one orbit for four props
		{"741", []string{"741"}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := must.OK(NewVanilla(tt.name))(t, "unexpected parsing err")
			assert.Equal(t, tt.expected, s.Dump().SiteOrbits)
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

func TestDual(t *testing.T) {
	tt := []struct{ pattern, dual string }{
		{"552", "633"},
		{"633", "552"},
		// self-dual: the high flash, 62340 and arithmetic progressions
		{"666000", "666000"},
		{"62340", "62340"},
		{"12345", "45123"},
		{"741", "741"},
		{"714", "714"},
		{"9753", "9753"},
		{"3", "3"},
		{"0", "0"},
		// a throw higher than 2b has none
		{"900", ""},
		{"8000", ""},
	}
	for _, test := range tt {
		t.Run(test.pattern, func(t *testing.T) {
			s := must.OK(NewVanilla(test.pattern))(t, "unexpected parsing err")
			assert.Equal(t, test.dual, s.Dump().Dual)
		})
	}
}

// The dual is a pattern for as many props, ground state and prime exactly
// when the pattern is, and taking it twice gives the pattern back.
func TestDualProperties(t *testing.T) {
	eachVanilla(func(s *VanillaSiteswap) {
		if s.Validate() != nil {
			return
		}
		d, ok := s.Dual()
		if !ok {
			assert.Greater(t, int(s.Height()), 2*s.Props(), "%v", s.heights)
			return
		}
		require.NoError(t, d.Validate(), "%v: dual %v", s.heights, d.heights)
		assert.Equal(t, s.Props(), d.Props(), "%v: props", s.heights)
		assert.Equal(t, s.Excited(), d.Excited(), "%v: excited", s.heights)
		assert.Equal(t, s.Prime(), d.Prime(), "%v: prime", s.heights)
		dd, ok := d.Dual()
		require.True(t, ok, "%v", s.heights)
		assert.Equal(t, s.heights, dd.heights, "%v: involution", s.heights)
	})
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
