package service

import (
	"testing"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// TestGeneratedPatternsAreNormalized checks the invariant that every pattern
// the service generates is already in its canonical form, whichever path in
// generate produced it: the generator, the prime search (on the dual graph
// too), the single-orbit generator or the multiplex walk.
func TestGeneratedPatternsAreNormalized(t *testing.T) {
	tests := []struct {
		name   string
		params GenerateParams
	}{
		{"generator", GenerateParams{Props: "3", Period: "1-6", Height: "0-6"}},
		{"excluded heights", GenerateParams{Props: "3", Period: "1-6", Height: "0-7", ExcludeHeights: "2"}},
		{"must heights", GenerateParams{Props: "3", Period: "1-6", Height: "0-7", MustHeights: "7"}},
		{"single orbit", GenerateParams{Props: "3", Period: "1-6", Height: "0-7", Filters: "single_orbit=only"}},
		{"prime search", GenerateParams{Props: "3", Period: "5-7", Height: "0-5", Filters: "prime=only"}},
		{"prime search, dual graph", GenerateParams{Props: "3", Period: "5-7", Height: "0-7", Filters: "prime=only"}},
		{"multiplex", GenerateParams{Props: "3", Period: "1-3", Height: "0-5", Multiplex: "2"}},
		{"multiplex start state", GenerateParams{Props: "3", Period: "1-3", Height: "0-5", Multiplex: "2", StartState: "21"}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			res, err := NewSiteswapService().GeneratePatterns(tc.params)
			if err != nil {
				t.Fatalf("GeneratePatterns(%+v): %v", tc.params, err)
			}
			if len(res.Siteswaps) == 0 {
				t.Fatal("no patterns generated, so this case proves nothing")
			}
			for _, ss := range res.Siteswaps {
				parsed, err := siteswap.New(ss.Notation)
				if err != nil {
					t.Fatalf("generated %s does not parse: %v", ss.Notation, err)
				}
				// a repeat (531531, 33) is kept as generated, for the
				// repeated filter; anything else is its canonical form
				if !parsed.IsRepeated && parsed.Normalized != ss.Notation {
					t.Errorf("generated %s, but its canonical form is %q", ss.Notation, parsed.Normalized)
				}
			}
		})
	}
}
