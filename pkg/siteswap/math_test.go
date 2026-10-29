package siteswap

import (
	"fmt"
	"math/rand/v2"
	"slices"
	"testing"
)

// maxRotationBrute is the O(n^2) reference: the lexicographically greatest
// rotation of a, found by scanning every rotation.
func maxRotationBrute(a []int) []int {
	if len(a) == 0 {
		return []int{}
	}
	r := newRotator(a)
	best := slices.Clone(r.Rotate(0))
	for i := 1; i < len(a); i++ {
		if c := r.Rotate(i); slices.Compare(c, best) > 0 {
			best = slices.Clone(c)
		}
	}
	return best
}

func TestMaxRotation(t *testing.T) {
	fixed := [][]int{
		{},
		{5},
		{1, 2, 3},
		{3, 2, 1},
		{2, 0, 1},
		{0, 1, 2, 0, 1, 2}, // periodic
		{1, 0, 1, 0},       // periodic with ties
		{2, 2, 2},          // all equal
		{4, 5, 0},          // lex-max is 5,0,4
		{7, 1, 1, 7, 1, 0},
	}
	for _, a := range fixed {
		t.Run(fmt.Sprintf("%v", a), func(t *testing.T) {
			got := maxRotation(a)
			if want := maxRotationBrute(a); !slices.Equal(got, want) {
				t.Errorf("maxRotation(%v) = %v; want %v", a, got, want)
			}
		})
	}

	rng := rand.New(rand.NewPCG(1, 2))
	for range 2000 {
		n := rng.IntN(9)
		a := make([]int, n)
		for i := range a {
			a[i] = rng.IntN(3) // small alphabet -> lots of ties/periodicity
		}
		if got, want := maxRotation(a), maxRotationBrute(a); !slices.Equal(got, want) {
			t.Fatalf("maxRotation(%v) = %v; want %v", a, got, want)
		}
	}
}

func TestFactorial(t *testing.T) {
	tests := []struct {
		n        int
		expected int
	}{
		{-13190284, -1},
		{-1, -1},
		{0, 1},
		{1, 1},
		{2, 2},
		{3, 6},
		{4, 24},
	}
	for _, test := range tests {
		t.Run(fmt.Sprintf("factorial(%d)", test.n), func(t *testing.T) {
			result := factorial(test.n)
			if result != test.expected {
				t.Errorf("expected %d, got %d", test.expected, result)
			}
		})
	}
}

func TestChoose(t *testing.T) {
	tests := []struct {
		n, k, expected int
	}{
		{0, 0, 1},
		{1, 0, 1},
		{1, 1, 1},
		{2, 0, 1},
		{2, 1, 2},
		{2, 2, 1},
		{5, 2, 10},
		{5, 3, 10},
		{-1, -1, 0},
		{-3512354, -34324, 0},
		{-1, 23423, 0},
		{32490324, -1, 0},
	}
	for _, test := range tests {
		t.Run(fmt.Sprintf("choose(%d,%d)", test.n, test.k), func(t *testing.T) {
			result := choose(test.n, test.k)
			if result != test.expected {
				t.Errorf("expected %d, got %d", test.expected, result)
			}
		})
	}
}

func TestPermutations(t *testing.T) {
	tests := []struct {
		n int
	}{
		{0},
		{1},
		{2},
		{3},
	}
	for _, test := range tests {
		t.Run(fmt.Sprintf("permutations(%d)", test.n), func(t *testing.T) {
			permGen := permuteN(test.n, true)
			perms := slices.Collect(permGen)
			// |perms| = n!
			expectedCount := factorial(test.n)
			t.Logf("perms: %v", perms)
			if len(perms) != expectedCount {
				t.Errorf("expected %d permutations, got %d", expectedCount, len(perms))
			}
			if hasDuplicateSlices(perms) {
				t.Errorf("expected no duplicate permutations, but found duplicates")
			}
		})
	}
}

func TestGCD(t *testing.T) {
	tests := []struct {
		a, b, expected int
	}{
		{0, 0, 0},
		{0, 5, 5},
		{5, 0, 5},
		{6, 3, 3},
		{12, 8, 4},
		{7, 13, 1},
		{48, 36, 12},
	}
	for _, test := range tests {
		t.Run(fmt.Sprintf("gcd(%d,%d)", test.a, test.b), func(t *testing.T) {
			if result := gcd(test.a, test.b); result != test.expected {
				t.Errorf("expected %d, got %d", test.expected, result)
			}
		})
	}
}

func TestEulerPhi(t *testing.T) {
	tests := []struct {
		m, expected int
	}{
		{1, 1},
		{2, 1},
		{3, 2},
		{4, 2},
		{5, 4},
		{6, 2},
		{7, 6},
		{9, 6},
		{10, 4},
		{12, 4},
		{13, 12},
	}
	for _, test := range tests {
		t.Run(fmt.Sprintf("eulerPhi(%d)", test.m), func(t *testing.T) {
			if result := eulerPhi(test.m); result != test.expected {
				t.Errorf("expected %d, got %d", test.expected, result)
			}
		})
	}
}

func TestCountNecklaces(t *testing.T) {
	tests := []struct {
		n, k, expected int
	}{
		// degenerate cases
		{0, 0, 1},
		{5, 0, 0},
		{0, 5, 1},
		{1, 1, 1},
		// the k=3 column of the count table
		{2, 3, 2},
		{3, 3, 4},
		{4, 3, 5},
		{5, 3, 7},
		{6, 3, 10},
		{7, 3, 12},
		// the n=k diagonal
		{4, 4, 10},
		{5, 5, 26},
		{6, 6, 80},
		{7, 7, 246},
	}
	for _, test := range tests {
		t.Run(fmt.Sprintf("countNecklaces(%d,%d)", test.n, test.k), func(t *testing.T) {
			if result := countNecklaces(test.n, test.k); result != test.expected {
				t.Errorf("expected %d, got %d", test.expected, result)
			}
		})
	}
}

func TestCyclicCompositionsExamples(t *testing.T) {
	tests := []struct {
		n, e, k int
		want    [][]int
	}{
		// e=1: full-rotation necklaces of length n summing to k
		{3, 1, 3, [][]int{{3, 0, 0}, {2, 1, 0}, {2, 0, 1}, {1, 1, 1}}},
		{2, 1, 1, [][]int{{1, 0}}},
		{1, 1, 2, [][]int{{2}}},
		{3, 1, 0, [][]int{{0, 0, 0}}},
		// e=n: no quotient -> every composition, in lex-descending order
		{2, 2, 2, [][]int{{2, 0}, {1, 1}, {0, 2}}},
		// degenerate length
		{0, 1, 0, [][]int{{}}},
		{0, 1, 5, [][]int{}},
	}
	for _, test := range tests {
		t.Run(fmt.Sprintf("cyclicCompositions(%d,%d,%d)", test.n, test.e, test.k), func(t *testing.T) {
			got := slices.Collect(cyclicCompositions(test.n, test.e, test.k, true))
			if !slices.EqualFunc(got, test.want, slices.Equal) {
				t.Errorf("expected %v, got %v", test.want, got)
			}
		})
	}
}

// allCompositions returns every length-n nonnegative composition summing to k.
func allCompositions(n, k int) [][]int {
	if n == 0 {
		if k == 0 {
			return [][]int{{}}
		}
		return [][]int{}
	}
	out := [][]int{}
	comp := make([]int, n)
	var rec func(i, rem int)
	rec = func(i, rem int) {
		if i == n-1 {
			comp[i] = rem
			out = append(out, slices.Clone(comp))
			return
		}
		for v := 0; v <= rem; v++ {
			comp[i] = v
			rec(i+1, rem-v)
		}
	}
	rec(0, k)
	return out
}

// canonUnderE returns the lexicographically greatest rotation of comp by
// multiples of e (the rotate-by-e equivalence).
func canonUnderE(comp []int, e int) []int {
	r := newRotator(comp)
	best := slices.Clone(comp)
	for j := e; j < len(comp); j += e {
		if c := r.Rotate(j); slices.Compare(c, best) > 0 {
			best = slices.Clone(c)
		}
	}
	return best
}

// cyclicCompositionsBrute independently enumerates the rotate-by-e classes by
// generating every composition, canonicalising and deduping. Returns them sorted.
func cyclicCompositionsBrute(n, e, k int) [][]int {
	seen := map[string][]int{}
	for _, comp := range allCompositions(n, k) {
		c := canonUnderE(comp, e)
		seen[fmt.Sprint(c)] = c
	}
	out := make([][]int, 0, len(seen))
	for _, c := range seen {
		out = append(out, c)
	}
	slices.SortFunc(out, slices.Compare)
	return out
}

func TestCyclicCompositionsMatchesBruteForce(t *testing.T) {
	for n := 1; n <= 7; n++ {
		for e := 1; e <= n; e++ {
			if n%e != 0 {
				continue
			}
			for k := 0; k <= 6; k++ {
				t.Run(fmt.Sprintf("n=%d,e=%d,k=%d", n, e, k), func(t *testing.T) {
					got := slices.Collect(cyclicCompositions(n, e, k, true))
					slices.SortFunc(got, slices.Compare)
					t.Logf("cyclicCompositions(%d,%d,%d) = %v", n, e, k, got)
					if hasDuplicateSlices(got) {
						t.Errorf("cyclicCompositions(%d,%d,%d) yielded duplicate classes", n, e, k)
					}
					if want := cyclicCompositionsBrute(n, e, k); !slices.EqualFunc(got, want, slices.Equal) {
						t.Errorf("cyclicCompositions(%d,%d,%d) = %v; brute force = %v", n, e, k, got, want)
					}
					// e=1 is the full-rotation count from last turn (note arg order:
					// countNecklaces takes (sum, parts)).
					if e == 1 {
						if want := countNecklaces(k, n); len(got) != want {
							t.Errorf("cyclicCompositions(%d,1,%d) yielded %d classes; countNecklaces(%d,%d) = %d",
								n, k, len(got), k, n, want)
						}
					}
				})
			}
		}
	}
}

// periodBrute is the reference for primitivePeriod: the smallest d dividing len(v) such that rotating v left by d
// leaves it unchanged: the length of v's repeating cycle. period of the empty
// slice is 0.
func periodBrute(v []int) int {
	n := len(v)
	if n == 0 {
		return 0
	}
	r := newRotator(v)
	for d := 1; d <= n; d++ {
		if n%d == 0 && slices.Equal(r.Rotate(d), v) {
			return d
		}
	}
	return n
}

func TestPeriod(t *testing.T) {
	tests := []struct {
		v    []int
		want int
	}{
		{[]int{}, 0},
		{[]int{5}, 1},
		{[]int{1, 2, 3}, 3},
		{[]int{2, 2, 2}, 1},
		{[]int{1, 0, 1, 0}, 2},
		{[]int{1, 2, 1, 2, 1, 2}, 2},
		{[]int{0, 1, 2, 0, 1, 3}, 6},
	}
	for _, test := range tests {
		t.Run(fmt.Sprintf("%v", test.v), func(t *testing.T) {
			if got := primitivePeriod(test.v); got != test.want {
				t.Errorf("primitivePeriod(%v) = %d; want %d", test.v, got, test.want)
			}
		})
	}
}

func TestPrimitivePeriod(t *testing.T) {
	tests := []struct {
		heights []Height
		want    int
	}{
		{[]Height{}, 0},
		{[]Height{3}, 1},
		{[]Height{3, 3}, 1},
		{[]Height{3, 3, 3}, 1},
		{[]Height{5, 3, 1}, 3},
		{[]Height{5, 3, 1, 5, 3, 1}, 3},
		{[]Height{5, 5, 5, 1}, 4},
		{[]Height{5, 3, 1, 5, 3}, 5},       // prefix is a suffix, but no power
		{[]Height{4, 4, 1, 4, 4, 1, 4}, 7}, // likewise, with p = 3
	}
	for _, test := range tests {
		t.Run(fmt.Sprintf("%v", test.heights), func(t *testing.T) {
			if got := primitivePeriod(test.heights); got != test.want {
				t.Errorf("primitivePeriod(%v) = %d; want %d", test.heights, got, test.want)
			}
		})
	}
}

// TestPrimitivePeriodMatchesPeriod checks primitivePeriod against
// periodBrute, which tries every divisor, on every sequence over {0, 1, 2} of length up
// to 8: a small alphabet gives many powers and near-powers.
func TestPrimitivePeriodMatchesPeriod(t *testing.T) {
	for n := range 9 {
		v := make([]int, n)
		for {
			if got, want := primitivePeriod(v), periodBrute(v); got != want {
				t.Fatalf("primitivePeriod(%v) = %d; want %d", v, got, want)
			}
			// next sequence in base 3, stopping after the last
			i := 0
			for i < n && v[i] == 2 {
				v[i] = 0
				i++
			}
			if i == n {
				break
			}
			v[i]++
		}
	}
}

func TestLift(t *testing.T) {
	tests := []struct {
		name  string
		skel  []int
		balls int
		want  [][]int
	}{
		{
			name:  "constant 0 to 3",
			skel:  []int{0, 0, 0},
			balls: 3,
			want:  [][]int{{9, 0, 0}, {6, 3, 0}, {6, 0, 3}, {3, 3, 3}},
		},
		{
			name:  "constant 1 to 3",
			skel:  []int{1, 1, 1},
			balls: 3,
			want:  [][]int{{7, 1, 1}, {4, 4, 1}},
		},
		{
			name:  "constant 2 to 3",
			skel:  []int{2, 2, 2},
			balls: 3,
			want:  [][]int{{5, 2, 2}},
		},
		{
			name:  "120 to 3",
			skel:  []int{1, 2, 0},
			balls: 3,
			want:  [][]int{{7, 2, 0}, {4, 5, 0}, {4, 2, 3}, {1, 8, 0}, {1, 2, 6}, {1, 5, 3}},
		},
		{
			name:  "fewer-balls-than-base",
			skel:  []int{1, 1, 1},
			balls: 0,
			want:  nil,
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got := slices.Collect(lift(test.skel, test.balls))
			slices.SortFunc(got, slices.Compare)
			slices.SortFunc(test.want, slices.Compare)
			if !slices.EqualFunc(got, test.want, slices.Equal) {
				t.Errorf("lift(%v, %d) = %v; want %v", test.skel, test.balls, got, test.want)
			}
		})
	}

	// property checks over valid bases (sum divisible by len).
	bases := [][]int{
		{1, 1, 1},
		{0, 0, 0},
		{2, 0, 2, 0}, // period 2
		{0, 1, 2},    // period 3
		{1, 2, 0},
	}
	for _, skel := range bases {
		for balls := 0; balls <= 6; balls++ {
			n := len(skel)
			lifts := slices.Collect(lift(skel, balls))
			if hasDuplicateSlices(slices.Clone(lifts)) {
				t.Errorf("lift(%v, %d) produced duplicates", skel, balls)
			}
			for _, p := range lifts {
				if Sum(p) != balls*n {
					t.Errorf("lift(%v, %d): pattern %v has %d balls", skel, balls, p, Sum(p)/n)
				}
				for i := range p {
					if p[i] < skel[i] || (p[i]-skel[i])%n != 0 {
						t.Errorf("lift(%v, %d): pattern %v is not skeleton + n*c", skel, balls, p)
					}
				}
			}
			// count equals the number of lift necklaces.
			k := balls - Sum(skel)/n
			classes := len(slices.Collect(cyclicCompositions(n, primitivePeriod(skel), k, true)))
			if k < 0 {
				classes = 0
			}
			if len(lifts) != classes {
				t.Errorf("lift(%v, %d) yielded %d patterns; want %d", skel, balls, len(lifts), classes)
			}
		}
	}
}

func BenchmarkPermutations(b *testing.B) {
	n := 10
	b.Run("Perms without allocation", func(b *testing.B) {
		for b.Loop() {
			for p := range permuteN(n, false) {
				_ = p
			}
		}
	})
	b.Run("Perms with allocation", func(b *testing.B) {
		for b.Loop() {
			for p := range permuteN(n, true) {
				_ = p
			}
		}
	})
}
