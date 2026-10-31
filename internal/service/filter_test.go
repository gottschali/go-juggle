package service

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestParseFilterSingleOrbit(t *testing.T) {
	specs := must.OK(ParseFilter("single_orbit=only"))(t, "ParseFilter(single_orbit=only)")
	require.Len(t, specs, 1)
	require.Equal(t, "single_orbit", specs[0].Criteria)
	require.Equal(t, string(FilterOnly), specs[0].Type)
}

func TestGenerateSingleOrbitFilter(t *testing.T) {
	s := NewSiteswapService()
	base := GenerateParams{Props: "4", Period: "4", Height: "0-16"}

	unfiltered, err := s.GeneratePatterns(base)
	require.NoError(t, err, "unfiltered")
	var wantOnly, wantExclude int
	for _, ss := range unfiltered.Siteswaps {
		if ss.IsSingleOrbit {
			wantOnly++
		} else {
			wantExclude++
		}
	}
	require.NotEqual(t, 0, wantOnly, "test params do not exercise both branches: only=%d exclude=%d", wantOnly, wantExclude)
	require.NotEqual(t, 0, wantExclude, "test params do not exercise both branches: only=%d exclude=%d", wantOnly, wantExclude)

	t.Run("only", func(t *testing.T) {
		p := base
		p.Filters = "single_orbit=only"
		res := must.OK(s.GeneratePatterns(p))(t)
		assert.Equal(t, wantOnly, res.Count)
		for _, ss := range res.Siteswaps {
			assert.True(t, ss.IsSingleOrbit, "single_orbit=only returned non-monorb %s", ss.Notation)
		}
	})

	t.Run("exclude", func(t *testing.T) {
		p := base
		p.Filters = "single_orbit=exclude"
		res := must.OK(s.GeneratePatterns(p))(t)
		assert.Equal(t, wantExclude, res.Count)
		for _, ss := range res.Siteswaps {
			assert.False(t, ss.IsSingleOrbit, "single_orbit=exclude returned monorb %s", ss.Notation)
		}
	})

	t.Run("include", func(t *testing.T) {
		p := base
		p.Filters = "single_orbit=include"
		res := must.OK(s.GeneratePatterns(p))(t)
		assert.Equal(t, unfiltered.Count, res.Count)
	})

	t.Run("combined with prime", func(t *testing.T) {
		p := base
		p.Filters = "prime=only,single_orbit=only"
		res := must.OK(s.GeneratePatterns(p))(t)
		for _, ss := range res.Siteswaps {
			assert.True(t, ss.IsSingleOrbit, "prime=only,single_orbit=only returned %s (prime=%v orbit=%v)", ss.Notation, ss.IsPrime, ss.IsSingleOrbit)
			assert.True(t, ss.IsPrime, "prime=only,single_orbit=only returned %s (prime=%v orbit=%v)", ss.Notation, ss.IsPrime, ss.IsSingleOrbit)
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
	require.NoError(t, err, "unfiltered")

	counts := map[string]int{}
	for _, mode := range []string{"only", "exclude"} {
		p := base
		p.Filters = "repeated=" + mode
		res := must.OK(s.GeneratePatterns(p))(t, "repeated=%s", mode)
		counts[mode] = res.Count
		for _, ss := range res.Siteswaps {
			shortened := ss.Normalized != ss.Notation
			assert.Equal(t, (mode == "only"), shortened, "repeated=%s returned %s (normalized %s, repeated=%v)", mode, ss.Notation, ss.Normalized, ss.IsRepeated)
			assert.Equal(t, shortened, ss.IsRepeated, "repeated=%s returned %s (normalized %s, repeated=%v)", mode, ss.Notation, ss.Normalized, ss.IsRepeated)
		}
	}
	assert.NotEqual(t, 0, counts["only"], "repeated only=%d + exclude=%d, want a split of all %d", counts["only"], counts["exclude"], unfiltered.Count)
	assert.Equal(t, unfiltered.Count, counts["only"]+counts["exclude"])
}

// TestGenerateMultiplexPrimeOnly checks that prime=only, the generator
// page's default, keeps the prime multiplex patterns rather than none.
func TestGenerateMultiplexPrimeOnly(t *testing.T) {
	s := NewSiteswapService()
	base := GenerateParams{Props: "3", Period: "1-3", Height: "0-5", Multiplex: "2"}
	all, err := s.GeneratePatterns(base)
	require.NoError(t, err)
	base.Filters = "prime=only"
	primes := must.OK(s.GeneratePatterns(base))(t)
	multiplex := 0
	for _, ss := range primes.Siteswaps {
		assert.True(t, ss.IsPrime, "prime=only returned the composite %s", ss.Notation)
		if ss.Flags.Multiplex {
			multiplex++
		}
	}
	assert.NotEqual(t, 0, multiplex, "prime=only kept %d of %d patterns, %d of them multiplex; want some multiplex, not all patterns", primes.Count, all.Count, multiplex)
	assert.Less(t, primes.Count, all.Count, "prime=only kept %d of %d patterns, %d of them multiplex; want some multiplex, not all patterns", primes.Count, all.Count, multiplex)
}
