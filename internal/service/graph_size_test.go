package service

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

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
			if got := siteswap.NumStates(tt.props, siteswap.Height(tt.height)); got != tt.states {
				t.Errorf("NumStates(%d, %d) = %d, want %d", tt.props, tt.height, got, tt.states)
			}
			err := checkGraphSize(tt.props, siteswap.Height(tt.height), tt.multiplex)
			if rejected := errors.Is(err, ErrGraphTooLarge); rejected != tt.wantRejected {
				t.Errorf("checkGraphSize(%d, %d, %d): rejected = %v, want %v (err = %v)",
					tt.props, tt.height, tt.multiplex, rejected, tt.wantRejected, err)
			}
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
			if rejected := errors.Is(err, ErrGraphTooLarge); rejected != tt.wantRejected {
				t.Errorf("checkDiagramSize(%d, %d): rejected = %v, want %v (err = %v)",
					tt.props, tt.height, rejected, tt.wantRejected, err)
			}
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
		if _, err := s.MakeGraphJSONBounded(tooBigProps, tooBigHeight, "1"); !errors.Is(err, ErrGraphTooLarge) {
			t.Errorf("oversized: err = %v, want ErrGraphTooLarge", err)
		}
		if _, err := s.MakeGraphJSONBounded(okProps, okHeight, "1"); err != nil {
			t.Errorf("ordinary: err = %v, want nil", err)
		}
	})
	t.Run("MakeDiagramGridBounded", func(t *testing.T) {
		if _, err := s.MakeDiagramGridBounded(tooBigProps, tooBigHeight); !errors.Is(err, ErrGraphTooLarge) {
			t.Errorf("oversized: err = %v, want ErrGraphTooLarge", err)
		}
		if _, err := s.MakeDiagramGridBounded(okProps, okHeight); err != nil {
			t.Errorf("ordinary: err = %v, want nil", err)
		}
	})
	t.Run("MakeDiagramBounded", func(t *testing.T) {
		if _, err := s.MakeDiagramBounded(DiagramParams{Props: tooBigProps, Height: tooBigHeight}); !errors.Is(err, ErrGraphTooLarge) {
			t.Errorf("oversized: err = %v, want ErrGraphTooLarge", err)
		}
		if _, err := s.MakeDiagramBounded(DiagramParams{Props: okProps, Height: okHeight}); err != nil {
			t.Errorf("ordinary: err = %v, want nil", err)
		}
	})
	t.Run("MakeDiagramPathBounded", func(t *testing.T) {
		// The state count comes from the pattern's prop count: 'a' is a
		// throw of 10, so this is a 10-prop pattern.
		if _, err := s.MakeDiagramPathBounded("aaaaaaaaaa", tooBigHeight); !errors.Is(err, ErrGraphTooLarge) {
			t.Errorf("oversized: err = %v, want ErrGraphTooLarge", err)
		}
		if _, err := s.MakeDiagramPathBounded("531", okHeight); err != nil {
			t.Errorf("ordinary: err = %v, want nil", err)
		}
	})
	t.Run("MakeGraphSVG", func(t *testing.T) {
		// Refused before graphviz is reached, so this needs no dot binary.
		_, err := s.MakeGraphSVG(context.Background(), "", tooBigProps, tooBigHeight, "1", false)
		if !errors.Is(err, ErrGraphTooLarge) {
			t.Errorf("oversized: err = %v, want ErrGraphTooLarge", err)
		}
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
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("err = %v, want context.Canceled", err)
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
	if !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("err = %v, want context.DeadlineExceeded", err)
	}
	if elapsed := time.Since(start); elapsed > 10*time.Second {
		t.Errorf("search took %v to notice the deadline", elapsed)
	}
}
