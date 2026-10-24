package siteswap

import (
	"math"
	"testing"
)

func TestBeatsPerSecond(t *testing.T) {
	// The reference cascade: 0.75s of hang time over two beats of flight
	// is 0.375s a beat.
	if got, want := BeatsPerSecond(3), 2*(1/ReferenceAirtime); math.Abs(got-want) > 1e-9 {
		t.Errorf("BeatsPerSecond(3) = %v, want %v", got, want)
	}
	// Higher patterns run faster, but less than linearly: the throws hang
	// longer too.
	three, five, seven := BeatsPerSecond(3), BeatsPerSecond(5), BeatsPerSecond(7)
	if !(three < five && five < seven) {
		t.Errorf("tempo should grow with height: %v, %v, %v", three, five, seven)
	}
	if ratio := five / three; ratio > 5.0/3.0 {
		t.Errorf("tempo grew faster than the height: %v", ratio)
	}
	// A throw with no flight time has no tempo of its own.
	for _, h := range []float64{0, 0.5, 2 * Dwell} {
		if got := BeatsPerSecond(h); got != 0 {
			t.Errorf("BeatsPerSecond(%v) = %v, want 0", h, got)
		}
	}
	if got := BeatsPerSecond(99); got != MaxBeatsPerSecond {
		t.Errorf("BeatsPerSecond(99) = %v, want the cap %v", got, MaxBeatsPerSecond)
	}
}

func TestCatchesPerMinute(t *testing.T) {
	// The cascades and fountains against the run records the model is
	// fitted to (juggling-records.com, catches per second), within 6%:
	// the model is a default, and pinning exact decimals here would only
	// make it unchangeable.
	records := []struct {
		notation  string
		perSecond float64
	}{
		{"3", 2.84},
		{"4", 3.30},
		{"5", 3.68},
		{"6", 3.97},
		{"7", 4.66},
	}
	for _, r := range records {
		s, err := New(r.notation)
		if err != nil {
			t.Fatalf("New(%q): %v", r.notation, err)
		}
		if got := s.CatchesPerMinute / 60; math.Abs(got/r.perSecond-1) > 0.06 {
			t.Errorf("%s runs at %.2f catches a second, the record is %.2f", r.notation, got, r.perSecond)
		}
	}

	tests := []struct {
		notation  string
		low, high float64
	}{
		{"531", 190, 215},    // one throw in three goes high, so faster than 3
		{"(4,4)", 190, 215},  // the 4-ball fountain in sync notation
		{"[43]14", 230, 280}, // a multiplex catch lands two props at once
	}
	for _, tt := range tests {
		t.Run(tt.notation, func(t *testing.T) {
			s, err := New(tt.notation)
			if err != nil {
				t.Fatalf("New(%q): %v", tt.notation, err)
			}
			if s.CatchesPerMinute < tt.low || s.CatchesPerMinute > tt.high {
				t.Errorf("CatchesPerMinute(%s) = %v, want between %v and %v", tt.notation, s.CatchesPerMinute, tt.low, tt.high)
			}
		})
	}
}

func TestCatchesPerMinuteOrder(t *testing.T) {
	// More props is more catches a minute, for the plain cascades and
	// fountains: what a cross-pattern comparison relies on.
	prev := 0.0
	for _, notation := range []string{"3", "4", "5", "6", "7", "9"} {
		s, err := New(notation)
		if err != nil {
			t.Fatalf("New(%q): %v", notation, err)
		}
		if s.CatchesPerMinute <= prev {
			t.Errorf("%s runs at %v, not faster than the pattern below it (%v)", notation, s.CatchesPerMinute, prev)
		}
		prev = s.CatchesPerMinute
	}
}

func TestCatchesPerMinuteSyncMatchesAsync(t *testing.T) {
	// (4,4) is the 4-ball fountain written in sync notation: a sync beat
	// is two async ones, so both must read the same rate.
	async, err := New("4")
	if err != nil {
		t.Fatalf("New(4): %v", err)
	}
	sync, err := New("(4,4)")
	if err != nil {
		t.Fatalf("New((4,4)): %v", err)
	}
	if async.CatchesPerMinute != sync.CatchesPerMinute {
		t.Errorf("4 runs at %v but (4,4) at %v", async.CatchesPerMinute, sync.CatchesPerMinute)
	}
}

func TestCatchesPerMinuteNoCatches(t *testing.T) {
	// Nothing is caught, so there is no rate to convert with.
	for _, notation := range []string{"0", "2", "1"} {
		s, err := New(notation)
		if err != nil {
			t.Fatalf("New(%q): %v", notation, err)
		}
		if s.CatchesPerMinute != 0 {
			t.Errorf("CatchesPerMinute(%s) = %v, want 0", notation, s.CatchesPerMinute)
		}
	}
}
