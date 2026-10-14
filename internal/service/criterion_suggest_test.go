package service

import (
	"testing"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

// Suggest walks the per-metric rows GROUP BY returns in whatever order it
// likes, so which metric wins must not depend on which came first.
func TestPreferredSuggestion(t *testing.T) {
	catches, duration := dbgen.MetricCatches, dbgen.MetricDuration
	tests := []struct {
		name         string
		sessions     int64
		metric       dbgen.Metric
		bestSessions int64
		bestMetric   dbgen.Metric
		want         bool
	}{
		{"more sessions wins", 9, duration, 4, catches, true},
		{"fewer sessions loses", 4, catches, 9, duration, false},
		{"catches breaks a tie", 5, catches, 5, duration, true},
		{"duration does not take a tie", 5, duration, 5, catches, false},
		{"a metric never displaces itself", 5, catches, 5, catches, false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := preferredSuggestion(tc.sessions, tc.metric, tc.bestSessions, tc.bestMetric); got != tc.want {
				t.Errorf("preferredSuggestion(%d, %s, %d, %s) = %v, want %v",
					tc.sessions, tc.metric, tc.bestSessions, tc.bestMetric, got, tc.want)
			}
		})
	}
}

// Whichever order the two metrics arrive in, the same one is suggested.
func TestPreferredSuggestionIsAntisymmetric(t *testing.T) {
	rows := []struct {
		sessions int64
		metric   dbgen.Metric
	}{
		{5, dbgen.MetricCatches},
		{5, dbgen.MetricDuration},
		{9, dbgen.MetricDuration},
	}
	for _, a := range rows {
		for _, b := range rows {
			if a == b {
				continue
			}
			forward := preferredSuggestion(a.sessions, a.metric, b.sessions, b.metric)
			backward := preferredSuggestion(b.sessions, b.metric, a.sessions, a.metric)
			if forward == backward {
				t.Errorf("%v vs %v: both orders answered %v, so the pick depends on the row order", a, b, forward)
			}
		}
	}
}
