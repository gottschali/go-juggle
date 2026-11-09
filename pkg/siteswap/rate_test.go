package siteswap

import (
	"math"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestBeatsPerSecond(t *testing.T) {
	// The reference cascade: 0.75s of hang time over two beats of flight
	// is 0.375s a beat.
	got, want := BeatsPerSecond(3), 2*(1/ReferenceAirtime)
	assert.LessOrEqual(t, math.Abs(got-want), 1e-9)
	// Higher patterns run faster, but less than linearly: the throws hang
	// longer too.
	three, five, seven := BeatsPerSecond(3), BeatsPerSecond(5), BeatsPerSecond(7)
	assert.True(t, (three < five && five < seven))
	ratio := five / three
	assert.LessOrEqual(t, ratio, 5.0/3.0)
	// A throw with no flight time has no tempo of its own.
	for _, h := range []float64{0, 0.5, 2 * Dwell} {
		got := BeatsPerSecond(h)
		assert.InDelta(t, 0, got, 1e-9, "BeatsPerSecond(%v) = %v, want 0", h, got)
	}
	got = BeatsPerSecond(99)
	assert.InDelta(t, MaxBeatsPerSecond, got, 1e-9)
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
		s := must.OK(New(r.notation))(t, "New(%q)", r.notation)
		got := s.CatchesPerMinute / 60
		assert.LessOrEqual(t, math.Abs(got/r.perSecond-1), 0.06, "%s runs at %.2f catches a second, the record is %.2f", r.notation, got, r.perSecond)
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
			s := must.OK(New(tt.notation))(t, "New(%q)", tt.notation)
			assert.GreaterOrEqual(t, s.CatchesPerMinute, tt.low, "CatchesPerMinute(%s) = %v, want between %v and %v", tt.notation, s.CatchesPerMinute, tt.low, tt.high)
			assert.LessOrEqual(t, s.CatchesPerMinute, tt.high, "CatchesPerMinute(%s) = %v, want between %v and %v", tt.notation, s.CatchesPerMinute, tt.low, tt.high)
		})
	}
}

func TestCatchesPerMinuteOrder(t *testing.T) {
	// More props is more catches a minute, for the plain cascades and
	// fountains: what a cross-pattern comparison relies on.
	prev := 0.0
	for _, notation := range []string{"3", "4", "5", "6", "7", "9"} {
		s := must.OK(New(notation))(t, "New(%q)", notation)
		assert.Greater(t, s.CatchesPerMinute, prev, "%s runs at %v, not faster than the pattern below it (%v)", notation, s.CatchesPerMinute, prev)
		prev = s.CatchesPerMinute
	}
}

func TestCatchesPerMinuteSyncMatchesAsync(t *testing.T) {
	// (4,4) is the 4-ball fountain written in sync notation: a sync beat
	// is two async ones, so both must read the same rate.
	async, err := New("4")
	require.NoError(t, err, "New(4)")
	sync := must.OK(New("(4,4)"))(t, "New((4,4))")
	assert.InDelta(t, sync.CatchesPerMinute, async.CatchesPerMinute, 1e-9)
}

func TestCatchesPerMinuteNoCatches(t *testing.T) {
	// Nothing is caught, so there is no rate to convert with.
	for _, notation := range []string{"0", "2", "1"} {
		s := must.OK(New(notation))(t, "New(%q)", notation)
		assert.InDelta(t, 0, s.CatchesPerMinute, 1e-9, "CatchesPerMinute(%s) = %v, want 0", notation, s.CatchesPerMinute)
	}
}

func TestCatchesPerMinutePolyrhythm(t *testing.T) {
	// A polyrhythm counts in its written beats, not the finer grid its
	// hands throw on: 4:3 (a grid of thirds) runs at about the rate of 3:2
	// (a grid of whole beats), not at a fraction of it.
	whole := must.OK(New("({4,4,4},{6,6})"))(t)
	thirds := must.OK(New("({4,4,4,4},{5¹⁄₃,5¹⁄₃,5¹⁄₃})"))(t)
	assert.InDelta(t, whole.CatchesPerMinute, thirds.CatchesPerMinute, 20)
}
