package siteswap

import (
	"slices"
	"testing"
)

// heightCounts reports how many times the pattern throws each height (rotation
// invariant, so it does not matter which representative was generated).
func heightCounts(s *VanillaSiteswap) map[Height]int {
	m := make(map[Height]int, len(s.heights))
	for _, h := range s.heights {
		m[h]++
	}
	return m
}

// keepContainingMultiset is the reference post-filter the integrated generator
// must match: keep patterns whose per-height throw counts cover the must-multiset
// (each height appears at least as many times as it is required).
func keepContainingMultiset(xs []*VanillaSiteswap, must []Height) []*VanillaSiteswap {
	need := make(map[Height]int)
	for _, m := range must {
		need[m]++
	}
	out := make([]*VanillaSiteswap, 0, len(xs))
	for _, s := range xs {
		counts := heightCounts(s)
		ok := true
		for h, c := range need {
			if counts[h] < c {
				ok = false
				break
			}
		}
		if ok {
			out = append(out, s)
		}
	}
	return out
}

func TestGenerateMustIncludeSingle(t *testing.T) {
	allowed := heightsUpTo(5)
	got, err := NewGenerator(3, 3, 5).WithHeights(allowed).WithMustHeights([]Height{5}).Generate()
	if err != nil {
		t.Fatal(err)
	}
	if len(got) == 0 {
		t.Fatal("expected some period-3 patterns that throw a 5")
	}
	for _, s := range got {
		if heightCounts(s)[5] < 1 {
			t.Errorf("pattern %s does not contain a 5", s)
		}
	}
}

func TestGenerateMustIncludeAll(t *testing.T) {
	allowed := heightsUpTo(6)
	got, err := NewGenerator(3, 4, 6).WithHeights(allowed).WithMustHeights([]Height{5, 6}).Generate()
	if err != nil {
		t.Fatal(err)
	}
	if len(got) == 0 {
		t.Fatal("expected patterns throwing both a 5 and a 6")
	}
	for _, s := range got {
		c := heightCounts(s)
		if c[5] < 1 || c[6] < 1 {
			t.Errorf("pattern %s missing a required height (5 and 6)", s)
		}
	}
}

// TestGenerateMustIncludeCount exercises per-height required counts: a repeated
// must-height demands that many occurrences. props 3 over period 4 has a sum
// budget of 12, so two gaps plus two throws summing to 12 is satisfiable.
func TestGenerateMustIncludeCount(t *testing.T) {
	allowed := heightsUpTo(12)
	got, err := NewGenerator(3, 4, 12).WithHeights(allowed).WithMustHeights([]Height{0, 0}).Generate()
	if err != nil {
		t.Fatal(err)
	}
	if len(got) == 0 {
		t.Fatal("expected patterns containing two gaps")
	}
	for _, s := range got {
		if heightCounts(s)[0] < 2 {
			t.Errorf("pattern %s has fewer than two gaps", s)
		}
	}
}

func TestGenerateMustIncludeZeroRequiresGap(t *testing.T) {
	allowed := heightsUpTo(5)
	got, err := NewGenerator(3, 3, 5).WithHeights(allowed).WithMustHeights([]Height{0}).Generate()
	if err != nil {
		t.Fatal(err)
	}
	if len(got) == 0 {
		t.Fatal("expected patterns containing a gap (0)")
	}
	for _, s := range got {
		if heightCounts(s)[0] < 1 {
			t.Errorf("pattern %s does not contain a 0", s)
		}
	}
}

func TestGenerateMustIncludeImpossibleIsEmpty(t *testing.T) {
	// 7 is outside the allowed range, so nothing can include it.
	allowed := heightsUpTo(6)
	got, err := NewGenerator(3, 2, 6).WithHeights(allowed).WithMustHeights([]Height{7}).Generate()
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 0 {
		t.Errorf("expected no patterns, got %d", len(got))
	}
}

// TestGenerateMustIncludeEquivalence is the strong correctness check: the
// integrated recursive generator must produce exactly the patterns that
// generating-everything-then-filtering would (no over/under pruning). The
// musts include repeated heights to exercise per-height counts.
func TestGenerateMustIncludeEquivalence(t *testing.T) {
	for props := uint(1); props <= 4; props++ {
		for period := uint(1); period <= 5; period++ {
			allowed := heightsUpTo(Height(props * period))
			all := generate(props, period, allowed, nil)
			musts := [][]Height{
				{0},
				{Height(props)},
				{Height(props), Height(props) + 1},
				{0, 0},
				{Height(props), Height(props)},
			}
			for _, must := range musts {
				want := sortedNotations(keepContainingMultiset(all, must))
				got := sortedNotations(generate(props, period, allowed, must))
				if !slices.Equal(got, want) {
					t.Errorf("props=%d period=%d must=%v: got %v want %v", props, period, must, got, want)
				}
			}
		}
	}
}

func TestGenerateMustIncludeSingleOrbit(t *testing.T) {
	allowed := heightsUpTo(16)
	base := NewGenerator(4, 4, 16).WithHeights(allowed).WithSingleOrbit()
	all, err := base.Generate()
	if err != nil {
		t.Fatal(err)
	}
	want := sortedNotations(keepContainingMultiset(all, []Height{7}))
	gotSwaps, err := base.WithMustHeights([]Height{7}).Generate()
	if err != nil {
		t.Fatal(err)
	}
	got := sortedNotations(gotSwaps)
	if !slices.Equal(got, want) {
		t.Errorf("single-orbit must={7}: got %v want %v", got, want)
	}
	for _, s := range gotSwaps {
		if !s.IsSingleOrbit() {
			t.Errorf("pattern %s is not single-orbit", s)
		}
	}
}
