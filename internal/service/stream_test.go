package service

import (
	"slices"
	"testing"

	"github.com/google/go-cmp/cmp"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// streamed runs a streaming generation and returns the batches it emitted
// alongside the summary result.
func streamed(t *testing.T, params GenerateParams) ([][]*siteswap.Siteswap, *GenerateResult) {
	t.Helper()
	var batches [][]*siteswap.Siteswap
	res, err := NewSiteswapService().GeneratePatternsStream(params, func(batch []*siteswap.Siteswap) bool {
		batches = append(batches, batch)
		return true
	})
	if err != nil {
		t.Fatalf("GeneratePatternsStream(%+v): %v", params, err)
	}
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
			want, err := NewSiteswapService().GeneratePatterns(tt.params)
			if err != nil {
				t.Fatalf("GeneratePatterns(%+v): %v", tt.params, err)
			}
			batches, res := streamed(t, tt.params)

			if res.Count != want.Count {
				t.Errorf("streamed Count = %d, collected = %d", res.Count, want.Count)
			}
			if len(res.Siteswaps) != 0 {
				t.Errorf("streamed result carries %d siteswaps; they belong in the batches",
					len(res.Siteswaps))
			}

			gotNotations := notationsOf(flatten(batches))
			wantNotations := notationsOf(want.Siteswaps)
			if diff := cmp.Diff(slices.Sorted(slices.Values(wantNotations)),
				slices.Sorted(slices.Values(gotNotations))); diff != "" {
				t.Errorf("streamed patterns differ from collected ones (-want +got):\n%s", diff)
			}
			if diff := cmp.Diff(wantNotations, res.Order); diff != "" {
				t.Errorf("Order differs from the collected sort order (-want +got):\n%s", diff)
			}
			if want.Reason != res.Reason {
				t.Errorf("streamed Reason = %q, collected = %q", res.Reason, want.Reason)
			}
		})
	}
}

// Batches have to arrive during the search, not as one lump at the end -
// otherwise streaming buys the caller nothing.
func TestStreamEmitsMultipleBatches(t *testing.T) {
	params := GenerateParams{Props: "3", Period: "1-7", Height: "0-7"}
	batches, res := streamed(t, params)
	if res.Count <= streamBatchSize {
		t.Fatalf("test needs more than %d results to see batching, got %d", streamBatchSize, res.Count)
	}
	if len(batches) < 2 {
		t.Errorf("got %d batch(es) for %d patterns, want them split up", len(batches), res.Count)
	}
	for i, batch := range batches {
		if len(batch) == 0 {
			t.Errorf("batch %d is empty", i)
		}
		if len(batch) > streamBatchSize {
			t.Errorf("batch %d holds %d patterns, over the %d limit", i, len(batch), streamBatchSize)
		}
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
			if err != nil {
				t.Fatalf("GeneratePatterns(%+v): %v", tt.params, err)
			}
			if unlimited.Count < 10 {
				t.Fatalf("test needs a bigger result set, got %d", unlimited.Count)
			}
			if unlimited.Truncated {
				t.Error("an unlimited generation reported itself truncated")
			}

			limited := tt.params
			limited.Limit = 7
			res, err := NewSiteswapService().GeneratePatterns(limited)
			if err != nil {
				t.Fatalf("GeneratePatterns(%+v): %v", limited, err)
			}
			if res.Count != 7 || len(res.Siteswaps) != 7 {
				t.Errorf("limit 7 gave Count %d and %d siteswaps", res.Count, len(res.Siteswaps))
			}
			if !res.Truncated {
				t.Error("a generation cut short by the limit did not report Truncated")
			}
			// Everything it did return still has to be a genuine result.
			want := make(map[string]bool, unlimited.Count)
			for _, ss := range unlimited.Siteswaps {
				want[ss.Notation] = true
			}
			for _, ss := range res.Siteswaps {
				if !want[ss.Notation] {
					t.Errorf("limited run returned %s, which the full run did not", ss.Notation)
				}
			}
		})
	}
}

// A limit at or above the full result set must not be reported as a cut-off.
func TestGenerateLimitAboveResultSet(t *testing.T) {
	params := GenerateParams{Props: "3", Period: "3", Height: "0-5"}
	full, err := NewSiteswapService().GeneratePatterns(params)
	if err != nil {
		t.Fatalf("GeneratePatterns(%+v): %v", params, err)
	}
	params.Limit = full.Count + 1
	res, err := NewSiteswapService().GeneratePatterns(params)
	if err != nil {
		t.Fatalf("GeneratePatterns(%+v): %v", params, err)
	}
	if res.Count != full.Count {
		t.Errorf("Count = %d with a limit above the result set, want %d", res.Count, full.Count)
	}
	if res.Truncated {
		t.Error("reported Truncated although every pattern was generated")
	}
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
	if err != nil {
		t.Fatalf("GeneratePatternsStream(%+v): %v", params, err)
	}
	if len(received) == 0 {
		t.Fatal("no patterns arrived before the stop")
	}
	if res.Count != len(received) {
		t.Errorf("Count = %d after stopping, but %d patterns arrived", res.Count, len(received))
	}
	if diff := cmp.Diff(slices.Sorted(slices.Values(notationsOf(received))),
		slices.Sorted(slices.Values(res.Order))); diff != "" {
		t.Errorf("Order does not cover exactly what arrived (-received +order):\n%s", diff)
	}
}

func TestGeneratePatternsStreamRejectsNilEmit(t *testing.T) {
	if _, err := NewSiteswapService().GeneratePatternsStream(
		GenerateParams{Props: "3", Period: "3", Height: "0-5"}, nil,
	); err == nil {
		t.Error("GeneratePatternsStream(nil) returned no error")
	}
}

func TestGenerateRejectsNegativeLimit(t *testing.T) {
	if _, err := NewSiteswapService().GeneratePatterns(
		GenerateParams{Props: "3", Period: "3", Height: "0-5", Limit: -1},
	); err == nil {
		t.Error("a negative limit was accepted")
	}
}
