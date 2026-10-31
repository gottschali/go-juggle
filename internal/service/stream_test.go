package service

import (
	"slices"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// streamed runs a streaming generation and returns the batches it emitted
// alongside the summary result.
func streamed(t *testing.T, params GenerateParams) ([][]*siteswap.Siteswap, *GenerateResult) {
	t.Helper()
	var batches [][]*siteswap.Siteswap
	res := must.OK(NewSiteswapService().GeneratePatternsStream(params, func(batch []*siteswap.Siteswap) bool {
		batches = append(batches, batch)
		return true
	}))(t, "GeneratePatternsStream(%+v)", params)
	return batches, res
}

func flatten(batches [][]*siteswap.Siteswap) []*siteswap.Siteswap {
	var all []*siteswap.Siteswap
	for _, batch := range batches {
		all = append(all, batch...)
	}
	return all
}

func notationsOf(siteswaps []*siteswap.Siteswap) []string {
	notations := make([]string, len(siteswaps))
	for i, ss := range siteswaps {
		notations[i] = ss.Notation
	}
	return notations
}

// The streamed batches together have to hold exactly the patterns the
// collecting call returns, and Order has to put them in the same sequence -
// that equivalence is the whole contract a streaming client relies on.
func TestStreamMatchesCollected(t *testing.T) {
	tests := []struct {
		name   string
		params GenerateParams
	}{
		{"generator", GenerateParams{Props: "3", Period: "1-5", Height: "0-6"}},
		{"prime search", GenerateParams{Props: "3", Period: "5-7", Height: "0-5", Filters: "prime=only"}},
		{"single orbit", GenerateParams{Props: "3", Period: "4", Height: "0-6", Filters: "single_orbit=only"}},
		{"multiplex", GenerateParams{Props: "3", Period: "2-3", Height: "0-5", Multiplex: "2"}},
		{"must heights", GenerateParams{Props: "3", Period: "3-4", Height: "0-7", MustHeights: "7"}},
		{"sorted by difficulty", GenerateParams{
			Props: "3", Period: "1-5", Height: "0-6", Sorters: "difficulty=desc",
		}},
		{"empty result", GenerateParams{Props: "3", Period: "2", Height: "0-3", MustHeights: "3,3"}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			want := must.OK(NewSiteswapService().GeneratePatterns(tt.params))(t, "GeneratePatterns(%+v)", tt.params)
			batches, res := streamed(t, tt.params)

			assert.Equal(t, want.Count, res.Count)
			assert.Empty(t, res.Siteswaps)

			gotNotations := notationsOf(flatten(batches))
			wantNotations := notationsOf(want.Siteswaps)
			assert.Equal(t, slices.Sorted(slices.Values(wantNotations)), slices.Sorted(slices.Values(gotNotations)))
			assert.Equal(t, wantNotations, res.Order)
			assert.Equal(t, want.Reason, res.Reason)
		})
	}
}

// Batches have to arrive during the search, not as one lump at the end -
// otherwise streaming buys the caller nothing.
func TestStreamEmitsMultipleBatches(t *testing.T) {
	params := GenerateParams{Props: "3", Period: "1-7", Height: "0-7"}
	batches, res := streamed(t, params)
	require.Greater(t, res.Count, streamBatchSize)
	assert.GreaterOrEqual(t, len(batches), 2, "got %d batch(es) for %d patterns, want them split up", len(batches), res.Count)
	for i, batch := range batches {
		assert.NotEmpty(t, batch, "batch %d is empty", i)
		assert.LessOrEqual(t, len(batch), streamBatchSize)
	}
}

func TestGenerateLimit(t *testing.T) {
	tests := []struct {
		name   string
		params GenerateParams
	}{
		{"generator", GenerateParams{Props: "3", Period: "1-6", Height: "0-7"}},
		{"prime search", GenerateParams{Props: "3", Period: "5-7", Height: "0-5", Filters: "prime=only"}},
		{"multiplex", GenerateParams{Props: "3", Period: "2-3", Height: "0-5", Multiplex: "2"}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			unlimited, err := NewSiteswapService().GeneratePatterns(tt.params)
			require.NoError(t, err, "GeneratePatterns(%+v)", tt.params)
			require.GreaterOrEqual(t, unlimited.Count, 10)
			assert.False(t, unlimited.Truncated, "an unlimited generation reported itself truncated")

			limited := tt.params
			limited.Limit = 7
			res := must.OK(NewSiteswapService().GeneratePatterns(limited))(t, "GeneratePatterns(%+v)", limited)
			assert.Equal(t, 7, res.Count, "limit 7 gave Count %d and %d siteswaps", res.Count, len(res.Siteswaps))
			assert.Len(t, res.Siteswaps, 7, "limit 7 gave Count %d and %d siteswaps", res.Count, len(res.Siteswaps))
			assert.True(t, res.Truncated, "a generation cut short by the limit did not report Truncated")
			// Everything it did return still has to be a genuine result.
			want := make(map[string]bool, unlimited.Count)
			for _, ss := range unlimited.Siteswaps {
				want[ss.Notation] = true
			}
			for _, ss := range res.Siteswaps {
				assert.True(t, want[ss.Notation])
			}
		})
	}
}

// A limit at or above the full result set must not be reported as a cut-off.
func TestGenerateLimitAboveResultSet(t *testing.T) {
	params := GenerateParams{Props: "3", Period: "3", Height: "0-5"}
	full, err := NewSiteswapService().GeneratePatterns(params)
	require.NoError(t, err, "GeneratePatterns(%+v)", params)
	params.Limit = full.Count + 1
	res := must.OK(NewSiteswapService().GeneratePatterns(params))(t, "GeneratePatterns(%+v)", params)
	assert.Equal(t, full.Count, res.Count)
	assert.False(t, res.Truncated, "reported Truncated although every pattern was generated")
}

// A consumer that stops reading stops the search, and still gets a coherent
// summary of what it did receive.
func TestStreamStopsWhenConsumerDeclines(t *testing.T) {
	params := GenerateParams{Props: "3", Period: "1-7", Height: "0-7"}
	var received []*siteswap.Siteswap
	res, err := NewSiteswapService().GeneratePatternsStream(params, func(batch []*siteswap.Siteswap) bool {
		received = append(received, batch...)
		return false // one batch is enough
	})
	require.NoError(t, err, "GeneratePatternsStream(%+v)", params)
	require.NotEmpty(t, received, "no patterns arrived before the stop")
	assert.Equal(t, len(received), res.Count)
	assert.Equal(t, slices.Sorted(slices.Values(notationsOf(received))), slices.Sorted(slices.Values(res.Order)))
}

func TestGeneratePatternsStreamRejectsNilEmit(t *testing.T) {
	_, err := NewSiteswapService().GeneratePatternsStream(
		GenerateParams{Props: "3", Period: "3", Height: "0-5"}, nil,
	)
	assert.Error(t, err, "GeneratePatternsStream(nil) returned no error")
}

func TestGenerateRejectsNegativeLimit(t *testing.T) {
	_, err := NewSiteswapService().GeneratePatterns(
		GenerateParams{Props: "3", Period: "3", Height: "0-5", Limit: -1},
	)
	assert.Error(t, err, "a negative limit was accepted")
}
