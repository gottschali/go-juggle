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

func TestGenerateSeparatedFilter(t *testing.T) {
	s := NewSiteswapService()
	base := GenerateParams{Props: "3", Period: "2-4", Height: "0-12"}

	unfiltered, err := s.GeneratePatterns(base)
	if err != nil {
		t.Fatalf("unfiltered: %v", err)
	}
	var wantOnly, wantExclude int
	for _, ss := range unfiltered.Siteswaps {
		if ss.IsSeparated {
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
		p.Filters = "separated=only"
		res, err := s.GeneratePatterns(p)
		if err != nil {
			t.Fatal(err)
		}
		if res.Count != wantOnly {
			t.Errorf("separated=only count = %d; want %d", res.Count, wantOnly)
		}
		for _, ss := range res.Siteswaps {
			if !ss.IsSeparated {
				t.Errorf("separated=only returned non-separated %s", ss.Notation)
			}
		}
	})

	t.Run("exclude", func(t *testing.T) {
		p := base
		p.Filters = "separated=exclude"
		res, err := s.GeneratePatterns(p)
		if err != nil {
			t.Fatal(err)
		}
		if res.Count != wantExclude {
			t.Errorf("separated=exclude count = %d; want %d", res.Count, wantExclude)
		}
	})
}
