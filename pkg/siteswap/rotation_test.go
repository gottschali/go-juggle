package siteswap

import (
	"cmp"
	"fmt"
	"math/rand"
	"slices"
	"testing"
)

// naiveLeastRotationIndex is the O(n^2) reference implementation:
// compare all rotations and keep the first minimal one.
func naiveLeastRotationIndex[T any](xs []T, compare func(a, b T) int) int {
	r := newRotator(xs)
	best := 0
	for i := 1; i < len(xs); i++ {
		if slices.CompareFunc(r.Rotate(i), r.Rotate(best), compare) < 0 {
			best = i
		}
	}
	return best
}

func TestLeastRotationIndex(t *testing.T) {
	tests := []struct {
		name string
		xs   []int
		want int
	}{
		{"single element", []int{3}, 0},
		{"already minimal", []int{1, 2, 3}, 0},
		{"needs rotation", []int{3, 1, 2}, 1},
		{"all equal", []int{7, 7, 7, 7}, 0},
		{"periodic", []int{2, 1, 2, 1}, 1},
		{"tie on prefix", []int{1, 1, 2, 1, 1, 2}, 0},
		{"long common prefix", []int{1, 1, 1, 2, 1, 1, 1, 1}, 4},
		{"descending", []int{5, 4, 3, 2, 1}, 4},
		{"two elements", []int{5, 1}, 1},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := leastRotationIndex(tt.xs, cmp.Compare); got != tt.want {
				t.Errorf("leastRotationIndex(%v) = %d; want %d", tt.xs, got, tt.want)
			}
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
		r := newRotator(heights)
		for i := range heights {
			got := Vanilla(slices.Clone(r.Rotate(i))...).normalizeRotation()
			if !slices.Equal(got.heights, want.heights) {
				t.Errorf("normalizeRotation of rotation %d of %v = %v; want %v", i, heights, got.heights, want.heights)
			}
			if ok, _ := got.isRotationNormalized(); !ok {
				t.Errorf("isRotationNormalized() = false after normalizing rotation %d of %v", i, heights)
			}
		}
	}
}

// naiveRotationNormalizedIndex is the previous O(n^2) implementation of
// isRotationNormalized, kept as a reference: smallest state wins, ties are
// broken by the lexicographically largest heights rotation.
func naiveRotationNormalizedIndex(s *VanillaSiteswap) int {
	states := slices.Collect(s.vanillaStates())
	r := newRotator(s.heights)
	minState := states[0]
	minIndex := 0
	for i := 1; i < s.Period(); i++ {
		switch cmp.Compare(states[i], minState) {
		case 0:
			if slices.Compare(r.Rotate(i), r.Rotate(minIndex)) > 0 {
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
	gen, err := g.Generate()
	if err != nil {
		t.Fatalf("Generate() returned error: %v", err)
	}
	patterns := make([][]Height, 0, len(gen))
	for _, s := range gen {
		patterns = append(patterns, s.heights)
	}
	patterns = append(patterns, longComposite(5, 4), longComposite(1, 10))
	for _, heights := range patterns {
		r := newRotator(heights)
		for i := range heights {
			s := Vanilla(slices.Clone(r.Rotate(i))...)
			want := naiveRotationNormalizedIndex(s)
			_, got := s.isRotationNormalized()
			if got != want {
				t.Fatalf("isRotationNormalized(%v) index = %d; want %d", s.heights, got, want)
			}
		}
	}
}

func TestLeastRotationIndexMatchesNaive(t *testing.T) {
	rng := rand.New(rand.NewSource(50))
	for range 2000 {
		n := 1 + rng.Intn(40)
		// a small alphabet forces ties and long shared prefixes
		xs := make([]int, n)
		for i := range xs {
			xs[i] = rng.Intn(3)
		}
		want := naiveLeastRotationIndex(xs, cmp.Compare)
		if got := leastRotationIndex(xs, cmp.Compare); got != want {
			t.Fatalf("leastRotationIndex(%v) = %d; want %d", xs, got, want)
		}
	}
}

func benchmarkKeys(b *testing.B, period int) []beatKey {
	b.Helper()
	// (3^pad 531)^reps: long stretches of equal keys with rare differences,
	// the hard case for the naive algorithm
	reps := 4
	pad := period/reps - 3
	s := Vanilla(longComposite(pad, reps)...)
	if err := s.Validate(); err != nil {
		b.Fatalf("Validate() returned error: %v", err)
	}
	keys := make([]beatKey, s.Period())
	for i, st := range s.states {
		keys[i] = beatKey{state: st, height: s.heights[i]}
	}
	return keys
}

// BenchmarkLeastRotation compares the O(n) two-pointer algorithm used by
// isRotationNormalized against the naive O(n^2) scan it replaced.
func BenchmarkLeastRotation(b *testing.B) {
	for _, period := range []int{100, 1000, 10000} {
		keys := benchmarkKeys(b, period)
		b.Run(fmt.Sprintf("naive/period=%d", period), func(b *testing.B) {
			for b.Loop() {
				naiveLeastRotationIndex(keys, compareBeatKeys)
			}
		})
		b.Run(fmt.Sprintf("twopointer/period=%d", period), func(b *testing.B) {
			for b.Loop() {
				leastRotationIndex(keys, compareBeatKeys)
			}
		})
	}
}
