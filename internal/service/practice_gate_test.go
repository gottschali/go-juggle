package service

import (
	"testing"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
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

// sessionValue folds the per-side rows SessionTrickStats returns. A bar
// that names no side counts the whole session's work on the trick, which
// is what a user who logged a left run and an untagged one expects.
func TestSessionValueFoldsSides(t *testing.T) {
	trick := pgtype.UUID{Bytes: [16]byte{1}, Valid: true}
	other := pgtype.UUID{Bytes: [16]byte{2}, Valid: true}
	num := func(f float64) pgtype.Numeric {
		n, err := numericFromFloat64(f)
		if err != nil {
			t.Fatalf("numericFromFloat64(%v): %v", f, err)
		}
		return n
	}
	left := dbgen.NullHandSide{HandSide: dbgen.HandSideLeft, Valid: true}
	right := dbgen.NullHandSide{HandSide: dbgen.HandSideRight, Valid: true}
	stats := []dbgen.SessionTrickStatsRow{
		// A left run of 43 over two attempts, a right one of 63, and an
		// untagged one of 20.
		{TrickID: trick, Metric: dbgen.MetricCatches, Side: left, Best: num(43), Total: num(70), Attempts: 2},
		{TrickID: trick, Metric: dbgen.MetricCatches, Side: right, Best: num(63), Total: num(63), Attempts: 1},
		{TrickID: trick, Metric: dbgen.MetricCatches, Best: num(20), Total: num(20), Attempts: 1},
		// Another trick, and another metric, are none of this bar's business.
		{TrickID: other, Metric: dbgen.MetricCatches, Best: num(999), Total: num(999), Attempts: 1},
		{TrickID: trick, Metric: dbgen.MetricDuration, Best: num(900), Total: num(900), Attempts: 1},
	}
	bar := func(stat dbgen.CriterionStat, side *dbgen.HandSide) Bar {
		return Bar{Metric: dbgen.MetricCatches, Stat: stat, Comparator: dbgen.ComparatorGte, Target: 50, Side: side}
	}

	for _, tc := range []struct {
		name string
		bar  Bar
		want float64
	}{
		{"best over every side", bar(dbgen.CriterionStatBest, nil), 63},
		{"total over every side", bar(dbgen.CriterionStatTotal, nil), 153},
		{"attempts over every side", bar(dbgen.CriterionStatCount, nil), 4},
		// 153 catches over 4 attempts, not the mean of the three means.
		{"mean over every side", bar(dbgen.CriterionStatMean, nil), 153.0 / 4},
		{"best on the left only", bar(dbgen.CriterionStatBest, ptr(dbgen.HandSideLeft)), 43},
		{"best on the right only", bar(dbgen.CriterionStatBest, ptr(dbgen.HandSideRight)), 63},
	} {
		got, read := sessionValue(stats, trick, tc.bar)
		if !read {
			t.Errorf("%s: nothing read", tc.name)
			continue
		}
		if got != tc.want {
			t.Errorf("%s = %v, want %v", tc.name, got, tc.want)
		}
	}

	// Nothing logged in the bar's metric is "not in this bar's terms",
	// which grading must not read as a miss.
	empty := Bar{Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatBest, Comparator: dbgen.ComparatorGte, Target: 50}
	if _, read := sessionValue(nil, trick, empty); read {
		t.Error("an empty session should read nothing")
	}
}
