package siteswapsvc

import (
	"context"
	"errors"
	"fmt"
	"math/rand"
	"slices"
	"strconv"
	"testing"
	"time"

	"github.com/gottschali/go-juggle/internal/must"
	"github.com/gottschali/go-juggle/pkg/siteswap"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMakeLadder(t *testing.T) {
	s := NewSiteswapService()

	l := must.OK(s.MakeLadder("741", "full", 0))(t)
	assert.Equal(t, 12, l.Beats)
	assert.Equal(t, 12, l.FullPeriod)

	assert.Equal(t, 6, must.OK(s.MakeLadder("531", "2", 0))(t).Beats)
	assert.Equal(t, 6, must.OK(s.MakeLadder("531", "span", 0))(t).Beats, "the hands swap every period of an odd pattern")
	assert.Equal(t, 2, must.OK(s.MakeLadder("4", "span", 0))(t).Beats)
	assert.Equal(t, 3, must.OK(s.MakeLadder("531", "", 0))(t).Beats, "a period unless told otherwise")
	assert.Equal(t, 24, must.OK(s.MakeLadder("531", "full", 24))(t).Beats, "beats win over repeat")

	for _, bad := range []struct{ pattern, repeat string }{
		{"54", "period"}, {"531", "often"}, {"531", "0"},
	} {
		_, err := s.MakeLadder(bad.pattern, bad.repeat, 0)
		require.Error(t, err, bad)
	}
}

func TestMakeLadderText(t *testing.T) {
	s := NewSiteswapService()

	text := must.OK(s.MakeLadderText("531", "period", 0, 2, ""))(t)
	assert.Contains(t, text, "●")
	assert.NotContains(t, text, "\x1b[")
	assert.Contains(t, must.OK(s.MakeLadderText("531", "period", 0, 1, "prop"))(t), "\x1b[")

	_, err := s.MakeLadderText("531", "period", 0, 3, "")
	require.Error(t, err)
	_, err = s.MakeLadderText("531", "period", 0, 2, "pink")
	require.Error(t, err)
}

// TestGraphSizeGuard checks the size predicate at its boundary.
//
// It calls checkGraphSize rather than the Bounded methods for the cases
// that are allowed: those build the graph for real, and the largest one
// the cap permits is far too slow to pay for in a unit test (an earlier
// version of this test timed out the whole package on it). The predicate
// is the thing with the interesting logic; that it is wired into each
// method is covered below.
func TestGraphSizeGuard(t *testing.T) {
	tests := []struct {
		name          string
		props, height int
		multiplex     int
		states        int
		wantRejected  bool
	}{
		{"the common case", 3, 5, 1, 10, false},
		{"largest allowed", 8, 16, 1, 12870, false},
		{"just over", 9, 18, 1, 48620, true},
		{"far over: ~90 MB of JSON", 10, 20, 1, 184756, true},
		{"multiplex scales the estimate", 8, 16, 2, 12870, true},
		{"multiplex below one is treated as one", 8, 16, 0, 12870, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := siteswap.NumStates(tt.props, siteswap.Height(tt.height))
			assert.Equal(t, tt.states, got, "NumStates(%d, %d) = %d, want %d", tt.props, tt.height, got, tt.states)
			err := checkGraphSize(tt.props, siteswap.Height(tt.height), tt.multiplex)
			rejected := errors.Is(err, ErrGraphTooLarge)
			assert.Equal(t, tt.wantRejected, rejected, "checkGraphSize(%d, %d, %d): rejected = %v, want %v (err = %v)", tt.props, tt.height, tt.multiplex, rejected, tt.wantRejected, err)
		})
	}
}

// TestDiagramSizeGuard checks the diagram budget, which is quadratic: the
// transition grid is states by states, so the state count that is fine for
// /graph is several gigabytes here.
func TestDiagramSizeGuard(t *testing.T) {
	tests := []struct {
		name          string
		props, height int
		wantRejected  bool
	}{
		{"the common case", 3, 5, false},
		{"252 states, around the frontend's own large-graph threshold", 5, 10, false},
		{"924 states is already 853776 cells", 6, 12, true},
		{"over the cell budget", 7, 14, true},
		{"what the graph cap alone would have allowed", 8, 16, true},
		{"the worst the schema accepts", 10, 20, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := checkDiagramSize(tt.props, siteswap.Height(tt.height))
			rejected := errors.Is(err, ErrGraphTooLarge)
			assert.Equal(t, tt.wantRejected, rejected, "checkDiagramSize(%d, %d): rejected = %v, want %v (err = %v)", tt.props, tt.height, rejected, tt.wantRejected, err)
		})
	}
}

// TestDiagramGuardIsTighterThanTheGraphGuard pins the relationship the two
// budgets exist to express: a diagram costs more per state than a graph,
// so anything the diagram allows the graph must allow too. If this ever
// inverts, one of the two caps has been changed without the other.
func TestDiagramGuardIsTighterThanTheGraphGuard(t *testing.T) {
	for props := 1; props <= 20; props++ {
		for height := props; height <= 20; height++ {
			h := siteswap.Height(height)
			if checkDiagramSize(props, h) == nil && checkGraphSize(props, h, 1) != nil {
				t.Errorf("props=%d height=%d: allowed as a diagram but refused as a graph", props, height)
			}
		}
	}
}

// TestBoundedEndpointsApplyTheGuard checks that each HTTP-facing method is
// actually wired to the predicate: an oversized request is refused before
// anything is built, and an ordinary one still works.
func TestBoundedEndpointsApplyTheGuard(t *testing.T) {
	s := NewSiteswapService()
	const tooBigProps, tooBigHeight = "10", "20"
	const okProps, okHeight = "3", "5"

	t.Run("MakeGraphJSONBounded", func(t *testing.T) {
		_, err := s.MakeGraphJSONBounded(tooBigProps, tooBigHeight, "1")
		require.ErrorIs(t, err, ErrGraphTooLarge)
		must.OK(s.MakeGraphJSONBounded(okProps, okHeight, "1"))(t)
	})
	t.Run("MakeSyncGraphJSONBounded", func(t *testing.T) {
		_, err := s.MakeSyncGraphJSONBounded(tooBigProps, tooBigHeight)
		require.ErrorIs(t, err, ErrGraphTooLarge)
		res := must.OK(s.MakeSyncGraphJSONBounded("3", "4"))(t)
		assert.Len(t, res.Nodes, 4)
	})
	t.Run("MakeDiagramGridBounded", func(t *testing.T) {
		_, err := s.MakeDiagramGridBounded(tooBigProps, tooBigHeight)
		require.ErrorIs(t, err, ErrGraphTooLarge)
		must.OK(s.MakeDiagramGridBounded(okProps, okHeight))(t)
	})
	t.Run("MakeDiagramBounded", func(t *testing.T) {
		_, err := s.MakeDiagramBounded(DiagramParams{Props: tooBigProps, Height: tooBigHeight})
		require.ErrorIs(t, err, ErrGraphTooLarge)
		must.OK(s.MakeDiagramBounded(DiagramParams{Props: okProps, Height: okHeight}))(t)
	})
	t.Run("MakeDiagramPathBounded", func(t *testing.T) {
		// The state count comes from the pattern's prop count: 'a' is a
		// throw of 10, so this is a 10-prop pattern.
		_, err := s.MakeDiagramPathBounded("aaaaaaaaaa", tooBigHeight)
		require.ErrorIs(t, err, ErrGraphTooLarge)
		must.OK(s.MakeDiagramPathBounded("531", okHeight))(t)
	})
	t.Run("MakeGraphSVG", func(t *testing.T) {
		// Refused before graphviz is reached, so this needs no dot binary.
		_, err := s.MakeGraphSVG(context.Background(), "", tooBigProps, tooBigHeight, "1", false)
		require.ErrorIs(t, err, ErrGraphTooLarge)
	})
}

// TestGenerateHonoursCancellation checks that a generation stops when its
// context ends instead of running to completion for a caller that has gone
// away.
func TestGenerateHonoursCancellation(t *testing.T) {
	s := NewSiteswapService()
	ctx, cancel := context.WithCancel(context.Background())
	cancel() // already given up on before the search starts

	// A range wide enough that running it to completion would take far
	// longer than this test is allowed.
	_, err := s.GeneratePatternsBounded(ctx, GenerateParams{
		Props:  "7",
		Height: "0-20",
		Period: "1-12",
	})
	require.ErrorIs(t, err, context.Canceled)
}

// TestGenerateHonoursCancellationWhileDiscarding is the same for searches
// that discard everything they find, so never hand the collector a pattern
// to notice the cancellation at: the polyrhythms and sync patterns that miss
// a must-include height.
func TestGenerateHonoursCancellationWhileDiscarding(t *testing.T) {
	s := NewSiteswapService()
	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	for _, p := range []GenerateParams{
		{Props: "8", Height: "0-20", Period: "1", Rhythm: "7:6", MustHeights: "19,19,19"},
		{Props: "7", Height: "0-16", Period: "1-5", Filters: "sync=only", MustHeights: "15,15,15"},
	} {
		_, err := s.GeneratePatternsBounded(ctx, p)
		require.ErrorIs(t, err, context.Canceled, p)
	}
}

// TestGenerateHonoursDeadline is the same for a deadline that expires
// mid-search, which is what the HTTP handler's timeout produces.
func TestGenerateHonoursDeadline(t *testing.T) {
	s := NewSiteswapService()
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()

	start := time.Now()
	_, err := s.GeneratePatternsBounded(ctx, GenerateParams{
		Props:  "7",
		Height: "0-20",
		Period: "1-12",
	})
	require.ErrorIs(t, err, context.DeadlineExceeded)
	elapsed := time.Since(start)
	assert.LessOrEqual(t, elapsed, 10*time.Second)
}

// primeViaGenerator generates with the same parameters but no prime filter,
// which keeps the service on the generator, and filters the result here. It is
// the reference the graph search path has to reproduce exactly.
func primeViaGenerator(t *testing.T, params GenerateParams) []string {
	t.Helper()
	params.Filters = ""
	res := must.OK(NewSiteswapService().GeneratePatterns(params))(t, "GeneratePatterns(%+v)", params)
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
	res := must.OK(NewSiteswapService().GeneratePatterns(params))(t, "GeneratePatterns(%+v)", params)
	notations := make([]string, 0, len(res.Siteswaps))
	for _, ss := range res.Siteswaps {
		assert.True(t, ss.IsPrime, "prime-only search returned the composite pattern %s", ss.Notation)
		notations = append(notations, ss.Notation)
	}
	assert.Equal(t, len(res.Siteswaps), res.Count)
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
			require.NotEmpty(t, want, "the reference found no prime patterns, so this case proves nothing")
			got := generatedNotations(t, params)
			assert.Equal(t, want, got)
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
			want := primeViaGenerator(t, tc.params)
			require.Empty(t, want)
			params := tc.params
			params.Filters = "prime=only"
			got := generatedNotations(t, params)
			assert.Empty(t, got)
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
			require.NotEmpty(t, want, "the reference found no patterns, so this case proves nothing")

			params := base
			params.Filters = tc.filters
			got := generatedNotations(t, params)
			assert.Equal(t, want, got)
		})
	}
}

func primeViaGeneratorFull(t *testing.T, params GenerateParams) []*siteswap.Siteswap {
	t.Helper()
	params.Filters = ""
	res := must.OK(NewSiteswapService().GeneratePatterns(params))(t, "GeneratePatterns(%+v)", params)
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
			filters := must.OK(ParseFilter(tc.filters))(t, "ParseFilter(%q)", tc.filters)
			_, got := primeSearchFor(tc.props, tc.maxHeight, tc.minPeriod, tc.maxPeriod, allowed, filters)
			assert.Equal(t, tc.want, got)
		})
	}
}

// TestPrimeSearchRoutingRejectsBadParams checks that impossible parameters stay
// with the generator, which owns the error messages for them.
func TestPrimeSearchRoutingRejectsBadParams(t *testing.T) {
	filters := must.OK(ParseFilter("prime=only"))(t, "ParseFilter")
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
			_, ok := primeSearchFor(tc.props, tc.maxHeight, 6, 6, nil, filters)
			assert.False(t, ok, "expected the generator to handle these parameters")
		})
	}
}

const (
	height0to7 = "0-7"
	height0to6 = "0-6"
)

// notationCounts returns how many times each single-character height appears in
// a notation, ignoring multiplex brackets.
func notationCounts(t *testing.T, notation string) map[siteswap.Height]int {
	t.Helper()
	m := make(map[siteswap.Height]int)
	for _, r := range notation {
		if r == '[' || r == ']' {
			continue
		}
		h := must.OK(siteswap.ParseHeight(string(r)))(t, "ParseHeight(%q)", string(r))
		m[h]++
	}
	return m
}

func TestGenerateMustHeightsVanilla(t *testing.T) {
	s := NewSiteswapService()
	base := GenerateParams{Props: "3", Period: "3", Height: height0to7}

	unfiltered, err := s.GeneratePatterns(base)
	require.NoError(t, err)
	var want int
	for _, ss := range unfiltered.Siteswaps {
		if notationCounts(t, ss.Notation)[7] > 0 {
			want++
		}
	}
	require.NotEqual(t, 0, want, "params do not exercise the filter: want=%d total=%d", want, unfiltered.Count)
	require.NotEqual(t, want, unfiltered.Count)

	p := base
	p.MustHeights = "7"
	res := must.OK(s.GeneratePatterns(p))(t)
	assert.Equal(t, want, res.Count)
	for _, ss := range res.Siteswaps {
		assert.NotEqual(t, 0, notationCounts(t, ss.Notation)[7])
	}
}

func TestGenerateMustHeightsMultiplex(t *testing.T) {
	s := NewSiteswapService()
	base := GenerateParams{Props: "3", Period: "2", Height: "0-5", Multiplex: "2"}

	unfiltered, err := s.GeneratePatterns(base)
	require.NoError(t, err)
	var want int
	for _, ss := range unfiltered.Siteswaps {
		if notationCounts(t, ss.Notation)[4] > 0 {
			want++
		}
	}
	require.NotEqual(t, 0, want, "multiplex params do not exercise the filter: want=%d total=%d", want, unfiltered.Count)
	require.NotEqual(t, want, unfiltered.Count)

	p := base
	p.MustHeights = "4"
	res := must.OK(s.GeneratePatterns(p))(t)
	assert.Equal(t, want, res.Count)
	for _, ss := range res.Siteswaps {
		assert.NotEqual(t, 0, notationCounts(t, ss.Notation)[4])
	}
}

// TestGenerateMustHeightsCount checks per-height required counts via repeats:
// must_heights=0,0 requires at least two gaps in every result.
func TestGenerateMustHeightsCount(t *testing.T) {
	s := NewSiteswapService()
	base := GenerateParams{Props: "3", Period: "4", Height: "0-12"}

	unfiltered, err := s.GeneratePatterns(base)
	require.NoError(t, err)
	var want int
	for _, ss := range unfiltered.Siteswaps {
		if notationCounts(t, ss.Notation)[0] >= 2 {
			want++
		}
	}
	require.NotEqual(t, 0, want, "params do not exercise the count filter: want=%d total=%d", want, unfiltered.Count)
	require.NotEqual(t, want, unfiltered.Count)

	p := base
	p.MustHeights = "0,0"
	res := must.OK(s.GeneratePatterns(p))(t)
	assert.Equal(t, want, res.Count)
	for _, ss := range res.Siteswaps {
		assert.GreaterOrEqual(t, notationCounts(t, ss.Notation)[0], 2)
	}
}

// TestGenerateMustHeightsInfeasibleReason: a provably unsatisfiable combination
// returns empty with a reason; a feasible-by-cheap-check but empty combination
// returns empty with no reason.
func TestGenerateMustHeightsInfeasibleReason(t *testing.T) {
	s := NewSiteswapService()

	// props 3, period 2: two throws must sum to 6, but 4+5=9 — impossible.
	infeasible := GenerateParams{Props: "3", Period: "2", Height: height0to6, MustHeights: "4,5"}
	res, err := s.GeneratePatterns(infeasible)
	require.NoError(t, err)
	assert.Equal(t, 0, res.Count)
	assert.NotEmpty(t, res.Reason, "infeasible must: expected a non-empty reason")

	// props 3, period 2: two 1s passes the cheap checks (count 2<=2, sum 2<=6)
	// but no period-2 pattern throws two 1s, so it is empty WITHOUT a reason.
	feasibleEmpty := GenerateParams{Props: "3", Period: "2", Height: height0to6, MustHeights: "1,1"}
	res = must.OK(s.GeneratePatterns(feasibleEmpty))(t)
	assert.Equal(t, 0, res.Count)
	assert.Empty(t, res.Reason)
}

// TestGenerateMustHeightsInfeasibleReasonBranches covers the other two provable
// infeasibility branches: a must-height outside the allowed set, and more
// required throws than the period can hold. (The sum branch is covered by
// TestGenerateMustHeightsInfeasibleReason.)
func TestGenerateMustHeightsInfeasibleReasonBranches(t *testing.T) {
	s := NewSiteswapService()

	// Must-height 9 is outside the requested range 0-7, so it can never appear.
	notAllowed := GenerateParams{Props: "3", Period: "3", Height: height0to7, MustHeights: "9"}
	res, err := s.GeneratePatterns(notAllowed)
	require.NoError(t, err)
	assert.Equal(t, 0, res.Count)
	assert.NotEmpty(t, res.Reason, "must-height outside range: expected a non-empty reason")

	// Three required throws but only period 2 (×multiplex 1) beats available.
	tooMany := GenerateParams{Props: "3", Period: "2", Height: height0to6, MustHeights: "1,1,1"}
	res = must.OK(s.GeneratePatterns(tooMany))(t)
	assert.Equal(t, 0, res.Count)
	assert.NotEmpty(t, res.Reason, "too many required throws: expected a non-empty reason")
}

func TestGenerateMustHeightsInvalid(t *testing.T) {
	s := NewSiteswapService()
	p := GenerateParams{Props: "3", Period: "3", Height: height0to7, MustHeights: "x"}
	_, err := s.GeneratePatterns(p)
	assert.Error(t, err, "expected error for invalid must_heights, got nil")
}

func TestGeneratePatternsBoundedRejectsOpenEndedRanges(t *testing.T) {
	s := NewSiteswapService()
	_, err := s.GeneratePatternsBounded(context.Background(), GenerateParams{Props: "3", Period: "3-", Height: height0to7})
	require.Error(t, err, "expected open-ended period to be rejected")
	_, err = s.GeneratePatternsBounded(context.Background(), GenerateParams{Props: "3", Period: "3", Height: "5-"})
	require.Error(t, err, "expected open-ended height to be rejected")
	_, err = s.GeneratePatternsBounded(context.Background(), GenerateParams{Props: "25", Period: "3", Height: height0to7})
	require.Error(t, err, "expected oversized props to be rejected")
}

func TestMakeGraphSVGRejectsOpenEndedQueryValues(t *testing.T) {
	s := NewSiteswapService()
	_, err := s.MakeGraphSVG(context.Background(), "", "3", "5-", "1", false)
	require.Error(t, err, "expected open-ended height to be rejected")
	_, err = s.MakeGraphSVG(context.Background(), "", "3", "5", "2-", false)
	require.Error(t, err, "expected open-ended multiplex to be rejected")
}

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
			require.NoError(t, err, "GeneratePatterns(%+v)", tc.params)
			require.NotEmpty(t, res.Siteswaps, "no patterns generated, so this case proves nothing")
			for _, ss := range res.Siteswaps {
				parsed := must.OK(siteswap.New(ss.Notation))(t, "generated %s does not parse", ss.Notation)
				// a repeat (531531, 33) is kept as generated, for the
				// repeated filter; anything else is its canonical form
				if !parsed.IsRepeated && parsed.Normalized != ss.Notation {
					t.Errorf("generated %s, but its canonical form is %q", ss.Notation, parsed.Normalized)
				}
			}
		})
	}
}

func TestSiteswapService_MakeDiagram(t *testing.T) {
	s := NewSiteswapService()

	res := must.OK(s.MakeDiagram(DiagramParams{Props: "3", Height: "5"}))(t, "MakeDiagram")
	assert.Equal(t, 3, res.Props)
	assert.Equal(t, 5, res.Height)
	assert.NotEmpty(t, res.Diagram)

	grid := must.OK(s.MakeDiagramGrid("3", "5"))(t, "MakeDiagramGrid")
	assert.Equal(t, 3, grid.Props)
	assert.Equal(t, res.Diagram, grid.ASCII(), "the grid and the text are one diagram")

	for _, bad := range []DiagramParams{{"x", "5"}, {"3", "x"}, {"3", ""}} {
		_, err := s.MakeDiagram(bad)
		require.Error(t, err, "%+v", bad)
	}
	_, err := s.MakeDiagramGrid("x", "5")
	assert.Error(t, err)
}

func TestSiteswapService_MakeDiagramPath(t *testing.T) {
	s := NewSiteswapService()

	path := must.OK(s.MakeDiagramPath("531", "5"))(t, "MakeDiagramPath")
	assert.Equal(t, 3, path.Props)
	assert.Len(t, path.Throws, 3, "one throw for each beat of 531")

	_, err := s.MakeDiagramPath("52", "5")
	require.Error(t, err, "52 is not a siteswap")
	_, err = s.MakeDiagramPath("531", "x")
	assert.Error(t, err)
}

func TestSiteswapService_BoundedRefusesWhatIsTooLarge(t *testing.T) {
	s := NewSiteswapService()

	_, err := s.MakeGraphJSONBounded("10", "20", "1")
	require.ErrorIs(t, err, ErrGraphTooLarge)
	_, err = s.MakeSyncGraphJSONBounded("10", "20")
	require.ErrorIs(t, err, ErrGraphTooLarge)
	_, err = s.MakeDiagramBounded(DiagramParams{Props: "10", Height: "20"})
	require.ErrorIs(t, err, ErrGraphTooLarge)
	_, err = s.MakeDiagramGridBounded("10", "20")
	require.ErrorIs(t, err, ErrGraphTooLarge)
	_, err = s.MakeDiagramPathBounded("9a8b7c6d5e4", "20")
	require.Error(t, err)

	small := must.OK(s.MakeGraphJSONBounded("3", "5", "1"))(t, "a small graph is built")
	assert.NotEmpty(t, small.Nodes)
	assert.NotEmpty(t, small.Edges)
}

func TestSiteswapService_Graphs(t *testing.T) {
	s := NewSiteswapService()

	full := must.OK(s.MakeGraphJSON("2", "4", "1"))(t, "MakeGraphJSON")
	assert.Len(t, full.Nodes, siteswap.NumStates(2, 4), "a node for each state")
	_, err := s.MakeGraphJSON("x", "4", "1")
	require.Error(t, err)
	_, err = s.MakeGraphJSON("2", "x", "1")
	require.ErrorContains(t, err, "height")
	_, err = s.MakeGraphJSON("2", "4", "x")
	require.ErrorContains(t, err, "multiplex")

	sync := must.OK(s.MakeSyncGraphJSON("2", "4"))(t, "MakeSyncGraphJSON")
	assert.NotEmpty(t, sync.Nodes)

	pattern := must.OK(s.MakeGraphForPatternJSON("531", false))(t, "MakeGraphForPatternJSON")
	compressed := must.OK(s.MakeGraphForPatternJSON("531", true))(t, "compressed")
	assert.LessOrEqual(t, len(compressed.Edges), len(pattern.Edges), "compressing merges edges, never adds them")
	_, err = s.MakeGraphForPatternJSON("52", false)
	require.Error(t, err)

	text := must.OK(s.MakeGraphForPattern("531", false))(t, "MakeGraphForPattern")
	assert.Contains(t, text, "digraph", "Graphviz source")
	assert.NotEmpty(t, must.OK(s.MakeGraph("2", "4", "1"))(t, "MakeGraph"))
}

func TestParseStrictIntInRange(t *testing.T) {
	for _, tc := range []struct {
		in      string
		want    int
		wantErr bool
	}{
		{"5", 5, false},
		{" 5 ", 5, false},
		{"1", 1, false},
		{"9", 9, false},
		{"0", 0, true},
		{"10", 0, true},
		{"5.5", 0, true},
		{"five", 0, true},
		{"", 0, true},
	} {
		got, err := parseStrictIntInRange(tc.in, 1, 9)
		assert.Equal(t, tc.wantErr, err != nil, "%q: %v", tc.in, err)
		assert.Equal(t, tc.want, got, "%q", tc.in)
	}
}

func TestSiteswapService_GetSiteswapInfo(t *testing.T) {
	s := NewSiteswapService()

	ss := s.GetSiteswapInfo("531")
	assert.True(t, ss.Valid)
	assert.Equal(t, 3, ss.Props)
	assert.Empty(t, ss.Slides)
	assert.Equal(t, []string{"(4x,2x)"}, s.GetSiteswapInfo("3").Slides)
	assert.Equal(t, []string{"3", "51"}, s.GetSiteswapInfo("(4x,2x)").Slides)

	// a sprung pattern says what it is the sprung version of
	assert.Equal(t, "3", s.GetSiteswapInfo("(6x,2x)*").Unsprung)
	assert.Equal(t, "423", s.GetSiteswapInfo("(8,2x)(2x,4)(6x,2x)*").Unsprung)
	assert.Empty(t, s.GetSiteswapInfo("(4,4)*").Unsprung)
	assert.Empty(t, s.GetSiteswapInfo("3").Unsprung)

	// A pattern that is not one is described, not refused: the info page
	// shows why.
	bad := s.GetSiteswapInfo("52")
	assert.False(t, bad.Valid)
	assert.Equal(t, "52", bad.Notation)
	assert.NotEmpty(t, bad.Error)
	assert.Empty(t, bad.Slides)
}

func TestSiteswapService_allowedHeights(t *testing.T) {
	s := NewSiteswapService()
	assert.Equal(t, []siteswap.Height{1, 3, 4, 5}, s.allowedHeights(1, 5, []siteswap.Height{2}))
	assert.Equal(t, []siteswap.Height{0, 1, 2}, s.allowedHeights(0, 2, nil))
	assert.Empty(t, s.allowedHeights(3, 3, []siteswap.Height{3}), "every height excluded")
}

func TestGenerateSync(t *testing.T) {
	s := NewSiteswapService()
	base := GenerateParams{Props: "3", Period: "1-2", Height: "0-4", Filters: "sync=only"}
	all := must.OK(s.GeneratePatterns(base))(t)
	require.NotZero(t, all.Count)
	for _, ss := range all.Siteswaps {
		assert.True(t, ss.Flags.Sync, ss.Notation)
		assert.Equal(t, 3, ss.Props, ss.Notation)
	}
	assert.Contains(t, notationsOf(all.Siteswaps), "(4x,2x)")

	p := base
	p.Filters = "sync=only,prime=only,repeated=exclude,single_orbit=only"
	p.ExcludeHeights = "0"
	p.MustHeights = "4"
	res := must.OK(s.GeneratePatterns(p))(t)
	require.NotZero(t, res.Count)
	for _, ss := range res.Siteswaps {
		assert.True(t, ss.IsPrime && !ss.IsRepeated && ss.IsSingleOrbit, ss.Notation)
		assert.NotContains(t, ss.Heights, siteswap.Height(0), ss.Notation)
		assert.Contains(t, ss.Heights, siteswap.Height(4), ss.Notation)
	}
}

func TestGenerateSyncRejects(t *testing.T) {
	s := NewSiteswapService()
	_, err := s.GeneratePatterns(GenerateParams{Props: "3", Period: "1", Height: "0-4", Filters: "sync=only", StartState: "111"})
	require.Error(t, err)
	_, err = s.GeneratePatternsBounded(context.Background(),
		GenerateParams{Props: "3", Period: "1-11", Height: "0-4", Filters: "sync=include"})
	require.Error(t, err)
	// vanilla periods are not capped by the sync limit when sync is excluded
	_, err = s.GeneratePatternsBounded(context.Background(),
		GenerateParams{Props: "3", Period: "11", Height: "0-4", Filters: "sync=exclude", Limit: 1})
	require.NoError(t, err)
}

// Include mixes both kinds; the height checks of the multiplex and prime
// search producers must not reject the sync patterns.
func TestGenerateSyncInclude(t *testing.T) {
	s := NewSiteswapService()
	for _, p := range []GenerateParams{
		{Props: "3", Period: "1-2", Height: "0-4", Filters: "sync=include"},
		{Props: "3", Period: "1-2", Height: "0-4", Filters: "sync=include", Multiplex: "2", ExcludeHeights: "1"},
		{Props: "3", Period: "1-2", Height: "0-4", Filters: "sync=include", MustHeights: "4"},
	} {
		res := must.OK(s.GeneratePatterns(p))(t)
		var sync, vanilla int
		for _, ss := range res.Siteswaps {
			if ss.Flags.Sync {
				sync++
			} else {
				vanilla++
			}
		}
		assert.NotZero(t, sync, "%+v", p)
		assert.NotZero(t, vanilla, "%+v", p)
	}
	syncOnly := must.OK(s.GeneratePatterns(GenerateParams{Props: "3", Period: "1-2", Height: "0-4", Filters: "sync=only"}))(t)
	vanilla := must.OK(s.GeneratePatterns(GenerateParams{Props: "3", Period: "1-2", Height: "0-4"}))(t)
	both := must.OK(s.GeneratePatterns(GenerateParams{Props: "3", Period: "1-2", Height: "0-4", Filters: "sync=include"}))(t)
	assert.Equal(t, syncOnly.Count+vanilla.Count, both.Count)
}

func TestGenerateSyncMultiplex(t *testing.T) {
	res := must.OK(NewSiteswapService().GeneratePatterns(
		GenerateParams{Props: "3", Period: "1", Height: "0-4", Filters: "sync=only", Multiplex: "2"}))(t)
	var multiplex int
	for _, ss := range res.Siteswaps {
		assert.True(t, ss.Flags.Sync, ss.Notation)
		if ss.Flags.Multiplex {
			multiplex++
		}
	}
	assert.NotZero(t, multiplex)
}

func TestGeneratePolyrhythms(t *testing.T) {
	s := NewSiteswapService()
	res := must.OK(s.GeneratePatterns(GenerateParams{Props: "4", Period: "1", Height: "0-6", Rhythm: "3:2"}))(t)
	require.NotZero(t, res.Count)
	res0 := res
	assert.Contains(t, notationsOf(res.Siteswaps), "({4,4,4},{6,6})")
	for _, ss := range res.Siteswaps {
		assert.True(t, ss.Flags.Polyrhythm, ss.Notation)
	}

	// the filters and whole-value heights apply as for any pattern
	p := GenerateParams{Props: "4", Period: "1", Height: "0-6", Rhythm: "2:3", ExcludeHeights: "0,2", Filters: "excited=exclude"}
	res = must.OK(s.GeneratePatterns(p))(t)
	require.NotZero(t, res.Count)
	for _, ss := range res.Siteswaps {
		assert.False(t, ss.IsExcited, ss.Notation)
		assert.NotContains(t, ss.Notation, "{0", ss.Notation)
		assert.NotContains(t, ss.Notation, ",0", ss.Notation)
	}

	// a polyrhythm is never sync, so the sync criterion does not apply
	for _, mode := range []string{"only", "include", "exclude"} {
		p := GenerateParams{Props: "4", Period: "1", Height: "0-6", Rhythm: "3:2", Filters: "sync=" + mode}
		assert.Equal(t, res0.Count, must.OK(s.GeneratePatterns(p))(t).Count, mode)
	}

	_, err := s.GeneratePatterns(GenerateParams{Props: "4", Period: "1", Height: "0-6", Rhythm: "3:2", Multiplex: "2"})
	require.Error(t, err)
	_, err = s.GeneratePatterns(GenerateParams{Props: "4", Period: "1", Height: "0-6", Rhythm: "3:3"})
	require.Error(t, err)
}

func TestGenerateLimitAppliesAfterSorting(t *testing.T) {
	svc := NewSiteswapService()
	res, err := svc.GeneratePatternsBounded(context.Background(), GenerateParams{
		Props: "5", Height: "-9", Period: "5-7", Filters: "prime=only",
		Sorters: "period=asc,notation=asc", Limit: 10,
	})
	require.NoError(t, err)
	require.Len(t, res.Siteswaps, 10)
	assert.True(t, res.Truncated)
	for _, ss := range res.Siteswaps {
		assert.Equal(t, 5, ss.Period, "the shortest periods come first, not the first found: %s", ss.Notation)
	}
}

func TestGenerateRandom(t *testing.T) {
	tests := []struct {
		name   string
		params GenerateParams
	}{
		{"generator", GenerateParams{Props: "3", Period: "1-5", Height: "0-6"}},
		{"prime search", GenerateParams{Props: "3", Period: "5-7", Height: "0-5", Filters: "prime=only"}},
		{"multiplex", GenerateParams{Props: "3", Period: "2-3", Height: "0-5", Multiplex: "2"}},
		{"sync", GenerateParams{Props: "3", Period: "1-2", Height: "0-5", Filters: "sync=only"}},
	}
	svc := NewSiteswapService()
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			all := must.OK(svc.GeneratePatterns(tt.params))(t)
			want := make(map[string]bool, all.Count)
			for _, ss := range all.Siteswaps {
				want[ss.Notation] = true
			}

			random := tt.params
			random.Random = true
			// The limit would bias the pick towards what is found first.
			random.Limit = 1
			seen := map[string]bool{}
			for range 60 {
				res := must.OK(svc.GeneratePatterns(random))(t)
				require.Len(t, res.Siteswaps, 1)
				assert.Equal(t, 1, res.Count)
				assert.False(t, res.Truncated)
				assert.True(t, want[res.Siteswaps[0].Notation], "%s is not a match", res.Siteswaps[0].Notation)
				seen[res.Siteswaps[0].Notation] = true
			}
			assert.Greater(t, len(seen), 1, "60 random picks out of %d were all the same", all.Count)
		})
	}
}

func TestGenerateRandomNoMatch(t *testing.T) {
	res := must.OK(NewSiteswapService().GeneratePatterns(
		GenerateParams{Props: "3", Period: "2", Height: "0-5", MustHeights: "9", Random: true},
	))(t)
	assert.Zero(t, res.Count)
	assert.Empty(t, res.Siteswaps)
}

func TestGenerateRandomStream(t *testing.T) {
	var got []*siteswap.Siteswap
	res := must.OK(NewSiteswapService().GeneratePatternsStream(
		GenerateParams{Props: "3", Period: "1-5", Height: "0-6", Random: true},
		func(batch []*siteswap.Siteswap) bool {
			got = append(got, batch...)
			return true
		},
	))(t)
	require.Len(t, got, 1)
	assert.Equal(t, 1, res.Count)
	assert.Equal(t, []string{got[0].Notation}, res.Order)
	assert.Empty(t, res.Siteswaps)
}

// A uniform sample: each of the n matches is the pick about equally often.
func TestCollectorSampleIsUniform(t *testing.T) {
	const n, trials = 5, 20000
	counts := make([]int, n)
	for range trials {
		c := newCollector(context.Background(), func(*siteswap.Siteswap) bool { return true }, 0, nil)
		c.sample = rand.Intn
		for i := range n {
			c.add(&siteswap.Siteswap{Notation: strconv.Itoa(i)})
		}
		require.Len(t, c.all, 1)
		i, _ := strconv.Atoi(c.all[0].Notation)
		counts[i]++
	}
	for i, got := range counts {
		assert.InDelta(t, trials/n, got, trials/n/10, "match %d was picked %d of %d times", i, got, trials)
	}
}

// A request far too big to list is still answered at once: the pick is
// drawn, not searched for.
func TestGenerateRandomIsFastOnHugeSearches(t *testing.T) {
	start := time.Now()
	res := must.OK(NewSiteswapService().GeneratePatterns(
		GenerateParams{Props: "7", Period: "10-16", Height: "0-20", Random: true},
	))(t)
	require.Len(t, res.Siteswaps, 1)
	assert.Equal(t, 7, res.Siteswaps[0].Props)
	assert.Less(t, time.Since(start), 2*time.Second)
}

// The drawn pick obeys the filters and height constraints.
func TestGenerateRandomObeysConstraints(t *testing.T) {
	svc := NewSiteswapService()
	for range 20 {
		res := must.OK(svc.GeneratePatterns(GenerateParams{
			Props: "4", Period: "4-8", Height: "0-9", ExcludeHeights: "1,2", MustHeights: "9",
			Filters: "prime=only,excited=exclude", Random: true,
		}))(t)
		require.Len(t, res.Siteswaps, 1)
		ss := res.Siteswaps[0]
		assert.True(t, ss.IsPrime, ss.Notation)
		assert.False(t, ss.IsExcited, ss.Notation)
		assert.Contains(t, ss.Notation, "9")
		assert.NotContains(t, ss.Notation, "1")
		assert.NotContains(t, ss.Notation, "2")
	}
}

// Where no draw can fit, the budget runs out and the search has the last
// word: here that there is no such pattern.
func TestGenerateRandomFallsBackToSearch(t *testing.T) {
	res := must.OK(NewSiteswapService().GeneratePatterns(
		GenerateParams{Props: "3", Period: "2-4", Height: "0-5", Filters: "prime=only,repeated=only", Random: true},
	))(t)
	assert.Zero(t, res.Count)
	assert.Empty(t, res.Siteswaps)
}

func TestCompletePatternTakesTheGeneratorsConstraints(t *testing.T) {
	svc := NewSiteswapService()
	res, err := svc.CompletePattern(CompleteParams{
		Prefix: "5",
		Props:  "3", Height: "1-5", ExcludeHeights: "4", Filters: "prime=only",
	})
	require.NoError(t, err)
	require.NotEmpty(t, res.Patterns)
	for _, p := range res.Patterns {
		ss, err := siteswap.New(p)
		require.NoError(t, err)
		assert.Equal(t, 3, ss.Props, p)
		assert.True(t, ss.IsPrime, p)
		assert.NotContains(t, ss.Heights, siteswap.Height(4), p)
		assert.NotContains(t, ss.Heights, siteswap.Height(0), p)
	}

	_, err = svc.CompletePattern(CompleteParams{Prefix: "5", Period: "0"})
	assert.Error(t, err)
}

func TestCompletePatternDoesNotLoop(t *testing.T) {
	svc := NewSiteswapService()
	complete := func(prefix string) []string {
		res, err := svc.CompletePattern(CompleteParams{Prefix: prefix})
		require.NoError(t, err)
		return res.Patterns
	}
	assert.Contains(t, complete("5551"), "55514")
	assert.Contains(t, complete("53"), "534")
	assert.NotContains(t, complete("55514"), "555144")
	assert.NotContains(t, complete("55514444"), "555144444")

	// 6 for five props is no pattern the field takes: it is still being written.
	res, err := svc.CompletePattern(CompleteParams{Prefix: "6", Props: "5"})
	require.NoError(t, err)
	assert.False(t, res.Complete)
	assert.Contains(t, res.Patterns, "64")
}

func TestCompletePatternOffersTheMirroredSyncShortcut(t *testing.T) {
	svc := NewSiteswapService()
	res, err := svc.CompletePattern(CompleteParams{Prefix: "(4,2x)"})
	require.NoError(t, err)
	require.NotEmpty(t, res.Patterns)
	assert.Equal(t, "(4,2x)*", res.Patterns[0])
	res, err = svc.CompletePattern(CompleteParams{Prefix: "(4,"})
	require.NoError(t, err)
	assert.Contains(t, res.Patterns, "(4,2x)*")
	res, err = svc.CompletePattern(CompleteParams{Prefix: "(4,2)"})
	require.NoError(t, err)
	assert.NotContains(t, res.Patterns, "(4,2)*", "no doubling of a pattern")

	// A * form is a pattern of its own, held to the field's props and period.
	res, err = svc.CompletePattern(CompleteParams{Prefix: "(6x,4)", Props: "4", Period: "3"})
	require.NoError(t, err)
	require.NotEmpty(t, res.Patterns)
	for _, pattern := range res.Patterns {
		ss, err := siteswap.New(pattern)
		require.NoError(t, err)
		assert.Equal(t, 4, ss.Props, pattern)
		assert.Equal(t, 3, ss.Period, pattern)
	}
}
