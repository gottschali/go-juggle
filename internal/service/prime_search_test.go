package service

import (
	"fmt"
	"slices"
	"testing"

	"github.com/google/go-cmp/cmp"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// primeViaGenerator generates with the same parameters but no prime filter,
// which keeps the service on the generator, and filters the result here. It is
// the reference the graph search path has to reproduce exactly.
func primeViaGenerator(t *testing.T, params GenerateParams) []string {
	t.Helper()
	params.Filters = ""
	res, err := NewSiteswapService().GeneratePatterns(params)
	if err != nil {
		t.Fatalf("GeneratePatterns(%+v): %v", params, err)
	}
	notations := make([]string, 0, len(res.Siteswaps))
	for _, ss := range res.Siteswaps {
		if ss.IsPrime {
			notations = append(notations, ss.Notation)
		}
	}
	slices.Sort(notations)
	return notations
}

func generatedNotations(t *testing.T, params GenerateParams) []string {
	t.Helper()
	res, err := NewSiteswapService().GeneratePatterns(params)
	if err != nil {
		t.Fatalf("GeneratePatterns(%+v): %v", params, err)
	}
	notations := make([]string, 0, len(res.Siteswaps))
	for _, ss := range res.Siteswaps {
		if !ss.IsPrime {
			t.Errorf("prime-only search returned the composite pattern %s", ss.Notation)
		}
		notations = append(notations, ss.Notation)
	}
	if res.Count != len(res.Siteswaps) {
		t.Errorf("Count = %d, but %d siteswaps returned", res.Count, len(res.Siteswaps))
	}
	slices.Sort(notations)
	return notations
}

// TestPrimeOnlyMatchesGenerator is the guard on routing prime-only requests to
// the graph search: whichever path runs, the answer must be the same.
func TestPrimeOnlyMatchesGenerator(t *testing.T) {
	tests := []struct {
		name   string
		params GenerateParams
	}{
		{"period range", GenerateParams{Props: "3", Period: "1-7", Height: "0-5"}},
		{"single long period", GenerateParams{Props: "3", Period: "7", Height: "0-5"}},
		{"below the threshold", GenerateParams{Props: "3", Period: "3", Height: "0-5"}},
		{"at the threshold", GenerateParams{Props: "3", Period: "5", Height: "0-5"}},
		{"taller graph", GenerateParams{Props: "3", Period: "6", Height: "0-7"}},
		{"more props", GenerateParams{Props: "5", Period: "6", Height: "0-7"}},
		{"minimum height", GenerateParams{Props: "4", Period: "6", Height: "2-8"}},
		{"narrow height range", GenerateParams{Props: "3", Period: "5", Height: "1-6"}},
		{"excluded heights", GenerateParams{Props: "3", Period: "6", Height: "0-7", ExcludeHeights: "1,2"}},
		{"must heights", GenerateParams{Props: "3", Period: "6", Height: "0-7", MustHeights: "7"}},
		{"repeated must height", GenerateParams{Props: "3", Period: "7", Height: "0-7", MustHeights: "7,7"}},
		{"one prop", GenerateParams{Props: "1", Period: "6", Height: "0-6"}},
		{"barely any room", GenerateParams{Props: "4", Period: "5", Height: "0-5"}},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			params := tc.params
			params.Filters = "prime=only"
			want := primeViaGenerator(t, tc.params)
			if len(want) == 0 {
				t.Fatal("the reference found no prime patterns, so this case proves nothing")
			}
			got := generatedNotations(t, params)
			if diff := cmp.Diff(want, got); diff != "" {
				t.Errorf("prime patterns differ (-generator +service):\n%s", diff)
			}
		})
	}
}

// TestPrimeOnlyFindsNothing covers the parameters that have no prime patterns
// at all, where the search must come back empty rather than invent any.
func TestPrimeOnlyFindsNothing(t *testing.T) {
	tests := []struct {
		name   string
		params GenerateParams
	}{
		// with no 0 or 1 throws available there is nothing prime to find here
		{"minimum height too high", GenerateParams{Props: "3", Period: "6", Height: "2-6"}},
		// the graph is a single state, so the only pattern is 4 repeated
		{"one state", GenerateParams{Props: "4", Period: "6", Height: "0-4"}},
		// a period longer than the graph can support
		{"beyond the bound", GenerateParams{Props: "3", Period: "9", Height: "0-5"}},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if want := primeViaGenerator(t, tc.params); len(want) != 0 {
				t.Fatalf("the reference found %v, so this is not an empty case", want)
			}
			params := tc.params
			params.Filters = "prime=only"
			if got := generatedNotations(t, params); len(got) != 0 {
				t.Errorf("expected no patterns, got %v", got)
			}
		})
	}
}

// TestPrimeOnlyWithOtherFilters checks that routing to the search leaves the
// other filters working, since they are applied after generation either way.
func TestPrimeOnlyWithOtherFilters(t *testing.T) {
	tests := []struct {
		name    string
		filters string
		keep    func(*siteswap.Siteswap) bool
	}{
		{"excited only", "prime=only,excited=only", func(s *siteswap.Siteswap) bool { return s.IsExcited }},
		{"ground only", "prime=only,excited=exclude", func(s *siteswap.Siteswap) bool { return !s.IsExcited }},
		{"single orbit only", "prime=only,single_orbit=only", func(s *siteswap.Siteswap) bool { return s.IsSingleOrbit }},
	}

	base := GenerateParams{Props: "3", Period: "6", Height: "0-7"}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			var want []string
			for _, n := range primeViaGeneratorFull(t, base) {
				if tc.keep(n) {
					want = append(want, n.Notation)
				}
			}
			slices.Sort(want)
			if len(want) == 0 {
				t.Fatal("the reference found no patterns, so this case proves nothing")
			}

			params := base
			params.Filters = tc.filters
			got := generatedNotations(t, params)
			if diff := cmp.Diff(want, got); diff != "" {
				t.Errorf("filtered patterns differ (-generator +service):\n%s", diff)
			}
		})
	}
}

func primeViaGeneratorFull(t *testing.T, params GenerateParams) []*siteswap.Siteswap {
	t.Helper()
	params.Filters = ""
	res, err := NewSiteswapService().GeneratePatterns(params)
	if err != nil {
		t.Fatalf("GeneratePatterns(%+v): %v", params, err)
	}
	var prime []*siteswap.Siteswap
	for _, ss := range res.Siteswaps {
		if ss.IsPrime {
			prime = append(prime, ss)
		}
	}
	return prime
}

// TestPrimeSearchRouting pins down when the graph search is used, so the
// thresholds cannot drift without a test noticing.
func TestPrimeSearchRouting(t *testing.T) {
	allowed := make([]siteswap.Height, 0, 8)
	for h := siteswap.Height(0); h <= 7; h++ {
		allowed = append(allowed, h)
	}

	tests := []struct {
		name      string
		props     int
		maxHeight siteswap.Height
		minPeriod int
		maxPeriod int
		filters   string
		want      bool
	}{
		{"prime only, long period", 3, 7, 5, 5, "prime=only", true},
		{"range reaching the threshold", 3, 7, 1, 5, "prime=only", true},
		{"period below the threshold", 3, 7, 1, 4, "prime=only", false},
		{"no filters", 3, 7, 6, 6, "", false},
		{"prime excluded", 3, 7, 6, 6, "prime=exclude", false},
		{"prime included, not only", 3, 7, 6, 6, "prime=include", false},
		{"other filter only", 3, 7, 6, 6, "excited=only", false},
		{"graph too big", 9, 18, 8, 8, "prime=only", false},
		{"dual graph is small enough", 3, 18, 8, 8, "prime=only", true},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			filters, err := ParseFilter(tc.filters)
			if err != nil {
				t.Fatalf("ParseFilter(%q): %v", tc.filters, err)
			}
			_, got := primeSearchFor(tc.props, tc.maxHeight, tc.minPeriod, tc.maxPeriod, allowed, filters)
			if got != tc.want {
				t.Errorf("primeSearchFor(...) = %v, want %v", got, tc.want)
			}
		})
	}
}

// TestPrimeSearchRoutingRejectsBadParams checks that impossible parameters stay
// with the generator, which owns the error messages for them.
func TestPrimeSearchRoutingRejectsBadParams(t *testing.T) {
	filters, err := ParseFilter("prime=only")
	if err != nil {
		t.Fatalf("ParseFilter: %v", err)
	}
	for _, tc := range []struct {
		props     int
		maxHeight siteswap.Height
	}{
		{0, 7},
		{-1, 7},
		{9, 5},
		{3, siteswap.MaxThrowHeight + 1},
	} {
		t.Run(fmt.Sprintf("%d_%d", tc.props, tc.maxHeight), func(t *testing.T) {
			if _, ok := primeSearchFor(tc.props, tc.maxHeight, 6, 6, nil, filters); ok {
				t.Error("expected the generator to handle these parameters")
			}
		})
	}
}
