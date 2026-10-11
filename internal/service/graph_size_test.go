package service

import (
	"context"
	"errors"
	"testing"
	"time"
)

// TestGraphSizeGuard checks that the bounded endpoints refuse the
// parameter combinations that would otherwise build a state graph far too
// big to serve, while still allowing the ordinary ones.
func TestGraphSizeGuard(t *testing.T) {
	s := NewSiteswapService()
	tests := []struct {
		props, height string
		wantRejected  bool
	}{
		{"3", "5", false},  // the common case
		{"8", "16", false}, // 12870 states, the biggest still allowed
		{"9", "18", true},  // 48620 states
		{"10", "20", true}, // 184756 states: ~90 MB of JSON
	}
	for _, tt := range tests {
		_, err := s.MakeGraphJSONBounded(tt.props, tt.height, "1")
		if rejected := errors.Is(err, ErrGraphTooLarge); rejected != tt.wantRejected {
			t.Errorf("MakeGraphJSONBounded(%s, %s): rejected = %v, want %v (err = %v)",
				tt.props, tt.height, rejected, tt.wantRejected, err)
		}
		_, err = s.MakeDiagramGridBounded(tt.props, tt.height)
		if rejected := errors.Is(err, ErrGraphTooLarge); rejected != tt.wantRejected {
			t.Errorf("MakeDiagramGridBounded(%s, %s): rejected = %v, want %v (err = %v)",
				tt.props, tt.height, rejected, tt.wantRejected, err)
		}
	}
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
