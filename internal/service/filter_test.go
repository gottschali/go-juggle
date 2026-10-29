package service

import (
	"testing"
)

func TestParseFilterSingleOrbit(t *testing.T) {
	specs, err := ParseFilter("single_orbit=only")
	if err != nil {
		t.Fatalf("ParseFilter(single_orbit=only): %v", err)
	}
	if len(specs) != 1 || specs[0].Criteria != "single_orbit" || specs[0].Type != string(FilterOnly) {
		t.Fatalf("ParseFilter(single_orbit=only) = %+v", specs)
	}
}

func TestGenerateSingleOrbitFilter(t *testing.T) {
	s := NewSiteswapService()
	base := GenerateParams{Props: "4", Period: "4", Height: "0-16"}

	unfiltered, err := s.GeneratePatterns(base)
	if err != nil {
		t.Fatalf("unfiltered: %v", err)
	}
	var wantOnly, wantExclude int
	for _, ss := range unfiltered.Siteswaps {
		if ss.IsSingleOrbit {
			wantOnly++
		} else {
			wantExclude++
		}
	}
	if wantOnly == 0 || wantExclude == 0 {
		t.Fatalf("test params do not exercise both branches: only=%d exclude=%d", wantOnly, wantExclude)
	}

	t.Run("only", func(t *testing.T) {
		p := base
		p.Filters = "single_orbit=only"
		res, err := s.GeneratePatterns(p)
		if err != nil {
			t.Fatal(err)
		}
		if res.Count != wantOnly {
			t.Errorf("single_orbit=only count = %d; want %d", res.Count, wantOnly)
		}
		for _, ss := range res.Siteswaps {
			if !ss.IsSingleOrbit {
				t.Errorf("single_orbit=only returned non-monorb %s", ss.Notation)
			}
		}
	})

	t.Run("exclude", func(t *testing.T) {
		p := base
		p.Filters = "single_orbit=exclude"
		res, err := s.GeneratePatterns(p)
		if err != nil {
			t.Fatal(err)
		}
		if res.Count != wantExclude {
			t.Errorf("single_orbit=exclude count = %d; want %d", res.Count, wantExclude)
		}
		for _, ss := range res.Siteswaps {
			if ss.IsSingleOrbit {
				t.Errorf("single_orbit=exclude returned monorb %s", ss.Notation)
			}
		}
	})

	t.Run("include", func(t *testing.T) {
		p := base
		p.Filters = "single_orbit=include"
		res, err := s.GeneratePatterns(p)
		if err != nil {
			t.Fatal(err)
		}
		if res.Count != unfiltered.Count {
			t.Errorf("single_orbit=include count = %d; want %d", res.Count, unfiltered.Count)
		}
	})

	t.Run("combined with prime", func(t *testing.T) {
		p := base
		p.Filters = "prime=only,single_orbit=only"
		res, err := s.GeneratePatterns(p)
		if err != nil {
			t.Fatal(err)
		}
		for _, ss := range res.Siteswaps {
			if !ss.IsSingleOrbit || !ss.IsPrime {
				t.Errorf("prime=only,single_orbit=only returned %s (prime=%v orbit=%v)", ss.Notation, ss.IsPrime, ss.IsSingleOrbit)
			}
		}
	})
}

// TestGenerateRepeatedFilter checks that repeated=only keeps exactly the
// patterns that are a shorter one repeated (531531, 33), which the
// canonical form shortens, and repeated=exclude the rest.
func TestGenerateRepeatedFilter(t *testing.T) {
	s := NewSiteswapService()
	base := GenerateParams{Props: "3", Period: "1-6", Height: "0-5"}
	unfiltered, err := s.GeneratePatterns(base)
	if err != nil {
		t.Fatalf("unfiltered: %v", err)
	}

	counts := map[string]int{}
	for _, mode := range []string{"only", "exclude"} {
		p := base
		p.Filters = "repeated=" + mode
		res, err := s.GeneratePatterns(p)
		if err != nil {
			t.Fatalf("repeated=%s: %v", mode, err)
		}
		counts[mode] = res.Count
		for _, ss := range res.Siteswaps {
			if shortened := ss.Normalized != ss.Notation; shortened != (mode == "only") || ss.IsRepeated != shortened {
				t.Errorf("repeated=%s returned %s (normalized %s, repeated=%v)", mode, ss.Notation, ss.Normalized, ss.IsRepeated)
			}
		}
	}
	if counts["only"] == 0 || counts["only"]+counts["exclude"] != unfiltered.Count {
		t.Errorf("repeated only=%d + exclude=%d, want a split of all %d", counts["only"], counts["exclude"], unfiltered.Count)
	}
}

// TestGenerateMultiplexPrimeOnly checks that prime=only, the generator
// page's default, keeps the prime multiplex patterns rather than none.
func TestGenerateMultiplexPrimeOnly(t *testing.T) {
	s := NewSiteswapService()
	base := GenerateParams{Props: "3", Period: "1-3", Height: "0-5", Multiplex: "2"}
	all, err := s.GeneratePatterns(base)
	if err != nil {
		t.Fatal(err)
	}
	base.Filters = "prime=only"
	primes, err := s.GeneratePatterns(base)
	if err != nil {
		t.Fatal(err)
	}
	multiplex := 0
	for _, ss := range primes.Siteswaps {
		if !ss.IsPrime {
			t.Errorf("prime=only returned the composite %s", ss.Notation)
		}
		if ss.Flags.Multiplex {
			multiplex++
		}
	}
	if multiplex == 0 || primes.Count >= all.Count {
		t.Errorf("prime=only kept %d of %d patterns, %d of them multiplex; want some multiplex, not all patterns",
			primes.Count, all.Count, multiplex)
	}
}
