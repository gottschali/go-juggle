package service

import (
	"context"
	"testing"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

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
		h, err := siteswap.ParseHeight(string(r))
		if err != nil {
			t.Fatalf("ParseHeight(%q): %v", string(r), err)
		}
		m[h]++
	}
	return m
}

func TestGenerateMustHeightsVanilla(t *testing.T) {
	s := NewSiteswapService()
	base := GenerateParams{Props: "3", Period: "3", Height: height0to7}

	unfiltered, err := s.GeneratePatterns(base)
	if err != nil {
		t.Fatal(err)
	}
	var want int
	for _, ss := range unfiltered.Siteswaps {
		if notationCounts(t, ss.Notation)[7] > 0 {
			want++
		}
	}
	if want == 0 || want == unfiltered.Count {
		t.Fatalf("params do not exercise the filter: want=%d total=%d", want, unfiltered.Count)
	}

	p := base
	p.MustHeights = "7"
	res, err := s.GeneratePatterns(p)
	if err != nil {
		t.Fatal(err)
	}
	if res.Count != want {
		t.Errorf("must_heights=7 count = %d; want %d", res.Count, want)
	}
	for _, ss := range res.Siteswaps {
		if notationCounts(t, ss.Notation)[7] == 0 {
			t.Errorf("must_heights=7 returned %s without a 7", ss.Notation)
		}
	}
}

func TestGenerateMustHeightsMultiplex(t *testing.T) {
	s := NewSiteswapService()
	base := GenerateParams{Props: "3", Period: "2", Height: "0-5", Multiplex: "2"}

	unfiltered, err := s.GeneratePatterns(base)
	if err != nil {
		t.Fatal(err)
	}
	var want int
	for _, ss := range unfiltered.Siteswaps {
		if notationCounts(t, ss.Notation)[4] > 0 {
			want++
		}
	}
	if want == 0 || want == unfiltered.Count {
		t.Fatalf("multiplex params do not exercise the filter: want=%d total=%d", want, unfiltered.Count)
	}

	p := base
	p.MustHeights = "4"
	res, err := s.GeneratePatterns(p)
	if err != nil {
		t.Fatal(err)
	}
	if res.Count != want {
		t.Errorf("multiplex must_heights=4 count = %d; want %d", res.Count, want)
	}
	for _, ss := range res.Siteswaps {
		if notationCounts(t, ss.Notation)[4] == 0 {
			t.Errorf("multiplex must_heights=4 returned %s without a 4", ss.Notation)
		}
	}
}

// TestGenerateMustHeightsCount checks per-height required counts via repeats:
// must_heights=0,0 requires at least two gaps in every result.
func TestGenerateMustHeightsCount(t *testing.T) {
	s := NewSiteswapService()
	base := GenerateParams{Props: "3", Period: "4", Height: "0-12"}

	unfiltered, err := s.GeneratePatterns(base)
	if err != nil {
		t.Fatal(err)
	}
	var want int
	for _, ss := range unfiltered.Siteswaps {
		if notationCounts(t, ss.Notation)[0] >= 2 {
			want++
		}
	}
	if want == 0 || want == unfiltered.Count {
		t.Fatalf("params do not exercise the count filter: want=%d total=%d", want, unfiltered.Count)
	}

	p := base
	p.MustHeights = "0,0"
	res, err := s.GeneratePatterns(p)
	if err != nil {
		t.Fatal(err)
	}
	if res.Count != want {
		t.Errorf("must_heights=0,0 count = %d; want %d", res.Count, want)
	}
	for _, ss := range res.Siteswaps {
		if notationCounts(t, ss.Notation)[0] < 2 {
			t.Errorf("must_heights=0,0 returned %s with fewer than two gaps", ss.Notation)
		}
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
	if err != nil {
		t.Fatal(err)
	}
	if res.Count != 0 {
		t.Errorf("infeasible must: expected 0 results, got %d", res.Count)
	}
	if res.Reason == "" {
		t.Error("infeasible must: expected a non-empty reason")
	}

	// props 3, period 2: two 1s passes the cheap checks (count 2<=2, sum 2<=6)
	// but no period-2 pattern throws two 1s, so it is empty WITHOUT a reason.
	feasibleEmpty := GenerateParams{Props: "3", Period: "2", Height: height0to6, MustHeights: "1,1"}
	res, err = s.GeneratePatterns(feasibleEmpty)
	if err != nil {
		t.Fatal(err)
	}
	if res.Count != 0 {
		t.Errorf("feasible-but-empty must: expected 0 results, got %d", res.Count)
	}
	if res.Reason != "" {
		t.Errorf("feasible-but-empty must: expected no reason, got %q", res.Reason)
	}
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
	if err != nil {
		t.Fatal(err)
	}
	if res.Count != 0 {
		t.Errorf("must-height outside range: expected 0 results, got %d", res.Count)
	}
	if res.Reason == "" {
		t.Error("must-height outside range: expected a non-empty reason")
	}

	// Three required throws but only period 2 (×multiplex 1) beats available.
	tooMany := GenerateParams{Props: "3", Period: "2", Height: height0to6, MustHeights: "1,1,1"}
	res, err = s.GeneratePatterns(tooMany)
	if err != nil {
		t.Fatal(err)
	}
	if res.Count != 0 {
		t.Errorf("too many required throws: expected 0 results, got %d", res.Count)
	}
	if res.Reason == "" {
		t.Error("too many required throws: expected a non-empty reason")
	}
}

func TestGenerateMustHeightsInvalid(t *testing.T) {
	s := NewSiteswapService()
	p := GenerateParams{Props: "3", Period: "3", Height: height0to7, MustHeights: "x"}
	if _, err := s.GeneratePatterns(p); err == nil {
		t.Error("expected error for invalid must_heights, got nil")
	}
}

func TestGeneratePatternsBoundedRejectsOpenEndedRanges(t *testing.T) {
	s := NewSiteswapService()
	_, err := s.GeneratePatternsBounded(context.Background(), GenerateParams{Props: "3", Period: "3-", Height: height0to7})
	if err == nil {
		t.Fatal("expected open-ended period to be rejected")
	}
	_, err = s.GeneratePatternsBounded(context.Background(), GenerateParams{Props: "3", Period: "3", Height: "5-"})
	if err == nil {
		t.Fatal("expected open-ended height to be rejected")
	}
	_, err = s.GeneratePatternsBounded(context.Background(), GenerateParams{Props: "25", Period: "3", Height: height0to7})
	if err == nil {
		t.Fatal("expected oversized props to be rejected")
	}
}

func TestMakeGraphSVGRejectsOpenEndedQueryValues(t *testing.T) {
	s := NewSiteswapService()
	_, err := s.MakeGraphSVG(context.Background(), "", "3", "5-", "1", false)
	if err == nil {
		t.Fatal("expected open-ended height to be rejected")
	}
	_, err = s.MakeGraphSVG(context.Background(), "", "3", "5", "2-", false)
	if err == nil {
		t.Fatal("expected open-ended multiplex to be rejected")
	}
}
