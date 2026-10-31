package service

import (
	"math"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

func TestEstimatedCatches(t *testing.T) {
	tests := []struct {
		name    string
		seconds float64
		rate    float64
		want    float64
		wantOK  bool
	}{
		{"two minutes of a 5-ball cascade", 120, 247.9, 496, true},
		{"rounded to a whole catch", 65, 160, 173, true},
		{"the floor: a short run says nothing", 9, 160, 0, false},
		{"exactly at the floor", MinConvertibleSeconds, 160, 27, true},
		{"no rate, no conversion", 120, 0, 0, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, ok := EstimatedCatches(tt.seconds, tt.rate)
			assert.Equal(t, tt.wantOK, ok, "EstimatedCatches(%v, %v) = %v, %v; want %v, %v", tt.seconds, tt.rate, got, ok, tt.want, tt.wantOK)
			assert.LessOrEqual(t, math.Abs(got-tt.want), 1e-9, "EstimatedCatches(%v, %v) = %v, %v; want %v, %v", tt.seconds, tt.rate, got, ok, tt.want, tt.wantOK)
		})
	}
}

func TestEstimatedSeconds(t *testing.T) {
	// 320 catches at 160 a minute is two minutes, and the round trip
	// comes back where it started.
	seconds, ok := EstimatedSeconds(320, 160)
	require.True(t, ok, "EstimatedSeconds(320, 160) = %v, %v; want 120, true", seconds, ok)
	require.InDelta(t, 120, seconds, 1e-9, "EstimatedSeconds(320, 160) = %v, %v; want 120, true", seconds, ok)
	catches, ok := EstimatedCatches(seconds, 160)
	assert.True(t, ok, "round trip = %v, %v; want 320, true", catches, ok)
	assert.InDelta(t, 320, catches, 1e-9, "round trip = %v, %v; want 320, true", catches, ok)
	// Too few catches to work out to a run worth converting.
	_, ok = EstimatedSeconds(20, 160)
	assert.False(t, ok, "20 catches is under the floor read as a duration, want no conversion")
	_, ok = EstimatedSeconds(320, 0)
	assert.False(t, ok, "without a rate there is no conversion")
}

func TestConvertMetric(t *testing.T) {
	// The same metric passes through untouched, floor and all: nothing is
	// being estimated.
	got, ok := ConvertMetric(dbgen.MetricDuration, dbgen.MetricDuration, 3, 0)
	assert.True(t, ok, "same metric = %v, %v; want 3, true", got, ok)
	assert.InDelta(t, 3, got, 1e-9, "same metric = %v, %v; want 3, true", got, ok)
	got, ok = ConvertMetric(dbgen.MetricDuration, dbgen.MetricCatches, 60, 160)
	assert.True(t, ok, "60s at 160/min = %v, %v; want 160, true", got, ok)
	assert.InDelta(t, 160, got, 1e-9, "60s at 160/min = %v, %v; want 160, true", got, ok)
	got, ok = ConvertMetric(dbgen.MetricCatches, dbgen.MetricDuration, 160, 160)
	assert.True(t, ok, "160 catches at 160/min = %v, %v; want 60, true", got, ok)
	assert.InDelta(t, 60, got, 1e-9, "160 catches at 160/min = %v, %v; want 60, true", got, ok)
}

func TestPatternRate(t *testing.T) {
	// The library's model, reached through the service: a 5-ball cascade
	// runs faster than a 3-ball one.
	three, five := PatternRate("3"), PatternRate("5")
	assert.Positive(t, three, "rates = %v, %v; want both set with 5 faster than 3", three, five)
	assert.Greater(t, five, three)
	for _, notation := range []string{"", "nonsense", "987"} {
		got := PatternRate(notation)
		assert.InDelta(t, 0, got, 1e-9, "PatternRate(%q) = %v, want 0", notation, got)
	}
}
