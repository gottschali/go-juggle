package service

import (
	"testing"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

func TestSessionStatsValue(t *testing.T) {
	// Twelve attempts at 5 ball: best run 47 catches, 300 catches over
	// the lot, so a mean of 25.
	stats := SessionStats{Best: 47, Mean: 25, Total: 300, Attempts: 12}
	for _, tc := range []struct {
		stat dbgen.CriterionStat
		want float64
	}{
		{dbgen.CriterionStatBest, 47},
		{dbgen.CriterionStatMean, 25},
		{dbgen.CriterionStatTotal, 300},
		{dbgen.CriterionStatCount, 12},
	} {
		if got := stats.Value(tc.stat); got != tc.want {
			t.Errorf("Value(%s) = %v, want %v", tc.stat, got, tc.want)
		}
	}
}

func TestEvaluateGateTarget(t *testing.T) {
	// "10 attempts at 5 ball", with four of them logged.
	p := EvaluateGate(4, 10, dbgen.ComparatorGte)
	if p.Limit {
		t.Error("a gte bar is a target, not a limit")
	}
	if p.Met || p.Done() {
		t.Error("four of ten attempts should leave the entry open")
	}
	if p.Remaining != 6 {
		t.Errorf("remaining = %v, want 6", p.Remaining)
	}

	// The tenth attempt ticks it off by itself.
	p = EvaluateGate(10, 10, dbgen.ComparatorGte)
	if !p.Met || !p.Done() {
		t.Error("reaching a target should tick the entry off")
	}
	if p.Breached {
		t.Error("a target cannot be breached")
	}
	if p.Remaining != 0 {
		t.Errorf("remaining = %v, want 0", p.Remaining)
	}
}

func TestEvaluateGateLimit(t *testing.T) {
	// "at most 15 minutes of 7 ball", five minutes in.
	p := EvaluateGate(300, 900, dbgen.ComparatorLte)
	if !p.Limit {
		t.Error("an lte bar is a limit")
	}
	if !p.Met {
		t.Error("a budget not yet spent is being respected")
	}
	if p.Breached {
		t.Error("five of fifteen minutes is not a breach")
	}
	if p.Remaining != 600 {
		t.Errorf("remaining = %v, want 600 seconds of budget left", p.Remaining)
	}
	// The whole point of the split: a limit is satisfied from the start,
	// so without it the entry would tick itself off before any practice.
	if p.Done() {
		t.Error("respecting a limit is not finishing the entry")
	}

	// Sixteen minutes: over budget.
	p = EvaluateGate(960, 900, dbgen.ComparatorLte)
	if p.Met || !p.Breached {
		t.Error("crossing a limit should breach it")
	}
	if p.Remaining != 0 {
		t.Errorf("remaining = %v, want no budget left", p.Remaining)
	}
	if p.Done() {
		t.Error("a breached limit still is not Done -- it is over, not achieved")
	}
}

func TestEvaluateGateEmptySession(t *testing.T) {
	// Nothing logged yet. A target is open; a limit is untouched, which
	// is the asymmetry Done() exists for.
	if EvaluateGate(0, 600, dbgen.ComparatorGte).Done() {
		t.Error("an untouched target should not be done")
	}
	if EvaluateGate(0, 900, dbgen.ComparatorLte).Done() {
		t.Error("an untouched limit should not be done either")
	}
	if !EvaluateGate(0, 900, dbgen.ComparatorLte).Met {
		t.Error("an untouched limit is being respected")
	}
}

func TestIsVolume(t *testing.T) {
	for stat, want := range map[dbgen.CriterionStat]bool{
		dbgen.CriterionStatBest:  false,
		dbgen.CriterionStatMean:  false,
		dbgen.CriterionStatTotal: true,
		dbgen.CriterionStatCount: true,
	} {
		if got := IsVolume(stat); got != want {
			t.Errorf("IsVolume(%s) = %v, want %v", stat, got, want)
		}
	}
}

func TestRingsAt(t *testing.T) {
	// Ten minutes of 4 ball, then ring so the warmup ends.
	at, ok := RingsAt(dbgen.MetricDuration, dbgen.CriterionStatTotal, true, 600)
	if !ok || at != 600 {
		t.Errorf("RingsAt for a duration gate = (%v, %v), want (600, true)", at, ok)
	}

	for _, tc := range []struct {
		name   string
		metric dbgen.Metric
		stat   dbgen.CriterionStat
		alarm  bool
	}{
		{"alarm off", dbgen.MetricDuration, dbgen.CriterionStatTotal, false},
		{"catches cannot be predicted from the clock", dbgen.MetricCatches, dbgen.CriterionStatCount, true},
		{"a single run is a stopwatch, not a gate", dbgen.MetricDuration, dbgen.CriterionStatBest, true},
	} {
		if _, ok := RingsAt(tc.metric, tc.stat, tc.alarm, 600); ok {
			t.Errorf("%s: should not ring", tc.name)
		}
	}
}
