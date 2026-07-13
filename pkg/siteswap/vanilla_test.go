package siteswap

import (
	"slices"
	"testing"

	"github.com/google/go-cmp/cmp"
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
			s, err := NewVanilla(tt.name)
			if err != nil {
				t.Fatalf("NewVanilla(%q): %v", tt.name, err)
			}
			if got := s.IsSingleOrbit(); got != tt.want {
				t.Errorf("IsSingleOrbit(%q) = %v; want %v", tt.name, got, tt.want)
			}
			// the dumped form carries the same flag
			if got := s.Dump().IsSingleOrbit; got != tt.want {
				t.Errorf("Dump(%q).IsSingleOrbit = %v; want %v", tt.name, got, tt.want)
			}
		})
	}
}

func TestIsSeparated(t *testing.T) {
	tests := []struct {
		name string
		want bool
	}{
		{"22", true},   // two 1-ball fixed-point orbits
		{"333", true},  // three independent 1-ball orbits
		{"330", true},  // two 1-ball orbits plus an empty beat
		{"3", false},   // props 3, single orbit
		{"522", false}, // single orbit, 3 balls
		{"531", false}, // orbit {0,2} carries 2 balls
		{"423", false}, // orbit {0,1} carries 2 balls
		{"40", false},  // single orbit carrying 2 balls (+ empty beat)
		{"441", false}, // single orbit
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s, err := NewVanilla(tt.name)
			if err != nil {
				t.Fatalf("NewVanilla(%q): %v", tt.name, err)
			}
			if got := s.IsSeparated(); got != tt.want {
				t.Errorf("IsSeparated(%q) = %v; want %v", tt.name, got, tt.want)
			}
			if got := s.Dump().IsSeparated; got != tt.want {
				t.Errorf("Dump(%q).IsSeparated = %v; want %v", tt.name, got, tt.want)
			}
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
			if ok, _ := s.isRotationNormalized(); !ok {
				t.Fatal("isRotationNormalized() should be true after normalization")
			}
			if slices.Compare(s.heights, tt.expected) != 0 {
				t.Errorf("expected heights %v, got %v", tt.expected, s.heights)
			}
		})
	}
}

func TestVanillaProperties(t *testing.T) {
	g := NewGenerator(3, 5, 7)
	gen, err := g.Generate()
	if err != nil {
		t.Fatalf("Generate() returned error: %v", err)
	}
	for _, s := range gen {
		// period == |states|
		if s.Period() != len(s.states) {
			t.Errorf("expected period %d to match number of states %d for %s", s.Period(), len(s.states), s)
		}
		// prime <=> composition is itself
		if len(s.Composition()) == 1 != s.Prime() {
			t.Errorf("expected prime property to match composition length for %s", s)
		}
		if len(s.Composition()) == 0 {
			t.Errorf("expected composition to not be empty for %s", s)
		}
		// excited <=> entry is not empty <=> exit is not empty
		if (len(s.Entry()) != 0) == !s.Excited() {
			t.Errorf("expected excited property to match entry length for %s", s)
		}
		entry := s.Entry()
		exit := s.Exit()
		if (len(entry) != 0) == !s.Excited() {
			t.Errorf("expected excited iff entry is not empty for %s", s)
		}
		if (len(exit) != 0) == !s.Excited() {
			t.Errorf("expected excited iff exit is not empty for %s", s)
		}
		// |orbits| == props
		s1, s2 := s.Orbits()
		if len(s1) != len(s2) {
			t.Errorf("expected compressed and full orbits to have the same length for %s", s)
		}
		if len(s1) != s.Props() {
			t.Errorf("expected orbits property to match props length for %s", s)
		}

		ground := groundState(uint(s.props))
		ts := TransitionBetween(ground, s.states[0])
		if len(ts) != len(entry) {
			t.Errorf("expected entry length %d to match transition length %d for %s", len(entry), len(ts), s)
		}
		for i, throw := range ts {
			if throw != entry[i] {
				t.Errorf("expected entry[%d] = %d to match transition[%d] = %d for %s", i, entry[i], i, throw, s)
			}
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
	if diff := cmp.Diff(a, b); diff != "" {
		t.Errorf("orbits mismatch (-want +got):\n%s", diff)
	}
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
			s, err := NewVanilla(tt.name)
			if err != nil {
				t.Errorf("unexpected parsing err: %v", err)
			}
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
			s, err := NewVanilla(tt.name)
			if err != nil {
				t.Errorf("unexpected parsing err: %v", err)
			}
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
				if comp.String() != tt.expected[i] {
					t.Errorf("expected component %d to be %s, got %s", i, tt.expected[i], comp)
				}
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
			s, err := NewVanilla(test.name)
			if err != nil {
				t.Errorf("unexpected parsing err: %v", err)
			}
			perm := s.permutation()
			if diff := cmp.Diff(perm, test.perm); diff != "" {
				t.Errorf("permutation mismatch (-want +got):\n%s", diff)
			}
			inv := perm.inverse()

			applied := inv.apply(perm)
			if diff := cmp.Diff(applied, identity[:len(test.perm)]); diff != "" {
				t.Errorf("inverse permutation does not yield identity (-want +got):\n%s", diff)
			}

			if diff := cmp.Diff(inv, test.inversePerm); diff != "" {
				t.Errorf("inverse permutation mismatch (-want +got):\n%s", diff)
			}
			inverse := s.Inverse()
			if diff := cmp.Diff(inverse.String(), test.inverse); diff != "" {
				t.Errorf("inverse mismatch (-want +got):\n%s", diff)
			}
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
			s, err := NewVanilla(test.name)
			if err != nil {
				t.Errorf("unexpected parsing err: %v", err)
			}
			if got := s.Dump().Inverse; got != test.inverse {
				t.Errorf("Dump().Inverse = %s, want %s", got, test.inverse)
      }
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
			s, err := NewVanilla(tt.name)
			if err != nil {
				t.Errorf("unexpected parsing err: %v", err)
			}
			if s.Scramblable() != tt.scramblable {
				t.Errorf("expected scramblable %v, got %v", tt.scramblable, s.Scramblable())
			}
		})
	}
}
