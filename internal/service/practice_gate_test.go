package service

import (
	"testing"

	"github.com/stretchr/testify/assert"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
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
		got := stats.Value(tc.stat)
		assert.InDelta(t, tc.want, got, 1e-9, "Value(%s) = %v, want %v", tc.stat, got, tc.want)
	}
}

func TestEvaluateGateTarget(t *testing.T) {
	// "10 attempts at 5 ball", with four of them logged.
	p := EvaluateGate(4, 10, dbgen.ComparatorGte)
	assert.False(t, p.Limit, "a gte bar is a target, not a limit")
	assert.False(t, p.Met, "four of ten attempts should leave the entry open")
	assert.False(t, p.Done(), "four of ten attempts should leave the entry open")
	assert.InDelta(t, 6, p.Remaining, 1e-9)

	// The tenth attempt ticks it off by itself.
	p = EvaluateGate(10, 10, dbgen.ComparatorGte)
	assert.True(t, p.Met, "reaching a target should tick the entry off")
	assert.True(t, p.Done(), "reaching a target should tick the entry off")
	assert.False(t, p.Breached, "a target cannot be breached")
	assert.InDelta(t, 0, p.Remaining, 1e-9)
}

func TestEvaluateGateLimit(t *testing.T) {
	// "at most 15 minutes of 7 ball", five minutes in.
	p := EvaluateGate(300, 900, dbgen.ComparatorLte)
	assert.True(t, p.Limit, "an lte bar is a limit")
	assert.True(t, p.Met, "a budget not yet spent is being respected")
	assert.False(t, p.Breached, "five of fifteen minutes is not a breach")
	assert.InDelta(t, 600, p.Remaining, 1e-9, 1e-9)
	// The whole point of the split: a limit is satisfied from the start,
	// so without it the entry would tick itself off before any practice.
	assert.False(t, p.Done(), "respecting a limit is not finishing the entry")

	// Sixteen minutes: over budget.
	p = EvaluateGate(960, 900, dbgen.ComparatorLte)
	assert.False(t, p.Met, "crossing a limit should breach it")
	assert.True(t, p.Breached, "crossing a limit should breach it")
	assert.InDelta(t, 0, p.Remaining, 1e-9, 1e-9)
	assert.False(t, p.Done(), "a breached limit still is not Done -- it is over, not achieved")
}

func TestEvaluateGateEmptySession(t *testing.T) {
	// Nothing logged yet. A target is open; a limit is untouched, which
	// is the asymmetry Done() exists for.
	assert.False(t, EvaluateGate(0, 600, dbgen.ComparatorGte).Done(), "an untouched target should not be done")
	assert.False(t, EvaluateGate(0, 900, dbgen.ComparatorLte).Done(), "an untouched limit should not be done either")
	assert.True(t, EvaluateGate(0, 900, dbgen.ComparatorLte).Met, "an untouched limit is being respected")
}

func TestIsVolume(t *testing.T) {
	for stat, want := range map[dbgen.CriterionStat]bool{
		dbgen.CriterionStatBest:  false,
		dbgen.CriterionStatMean:  false,
		dbgen.CriterionStatTotal: true,
		dbgen.CriterionStatCount: true,
	} {
		got := IsVolume(stat)
		assert.Equal(t, want, got, "IsVolume(%s) = %v, want %v", stat, got, want)
	}
}

func TestRingsAt(t *testing.T) {
	// Ten minutes of 4 ball, then ring so the warmup ends.
	at, ok := RingsAt(dbgen.MetricDuration, dbgen.CriterionStatTotal, true, 600)
	assert.True(t, ok, "RingsAt for a duration gate = (%v, %v), want (600, true)", at, ok)
	assert.InDelta(t, 600, at, 1e-9, "RingsAt for a duration gate = (%v, %v), want (600, true)", at, ok)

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
		_, ok := RingsAt(tc.metric, tc.stat, tc.alarm, 600)
		assert.False(t, ok, "%s: should not ring", tc.name)
	}
}

// sessionValue folds the per-side rows SessionTrickStats returns. A bar
// that names no side counts the whole session's work on the trick, which
// is what a user who logged a left run and an untagged one expects.
func TestSessionValueFoldsSides(t *testing.T) {
	trick := pgtype.UUID{Bytes: [16]byte{1}, Valid: true}
	other := pgtype.UUID{Bytes: [16]byte{2}, Valid: true}
	num := func(f float64) pgtype.Numeric {
		n := must.OK(numericFromFloat64(f))(t, "numericFromFloat64(%v)", f)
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
		{"best on the left only", bar(dbgen.CriterionStatBest, new(dbgen.HandSideLeft)), 43},
		{"best on the right only", bar(dbgen.CriterionStatBest, new(dbgen.HandSideRight)), 63},
	} {
		got, read := sessionValue(stats, trick, tc.bar)
		if !read {
			t.Errorf("%s: nothing read", tc.name)
			continue
		}
		assert.InDelta(t, tc.want, got, 1e-9, "%s = %v, want %v", tc.name, got, tc.want)
	}

	// Nothing logged in the bar's metric is "not in this bar's terms",
	// which grading must not read as a miss.
	empty := Bar{Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatBest, Comparator: dbgen.ComparatorGte, Target: 50}
	_, read := sessionValue(nil, trick, empty)
	assert.False(t, read, "an empty session should read nothing")
}

// A trick entry with no bar has nothing to reach, so a single log of the
// trick in the session completes it; a log of another trick, or none, does
// not, and neither does an entry with no trick.
func TestEntryWithoutABarIsDoneOnceLogged(t *testing.T) {
	trick := pgtype.UUID{Bytes: [16]byte{1}, Valid: true}
	other := pgtype.UUID{Bytes: [16]byte{2}, Valid: true}
	logged := []dbgen.SessionTrickStatsRow{
		{TrickID: trick, Metric: dbgen.MetricCatches, Attempts: 1},
	}
	entry := func(id pgtype.UUID) dbgen.PlanItem { return dbgen.PlanItem{TrickID: id} }

	if v := entryView(entry(trick), nil, logged); !v.Done || v.Bar != nil {
		t.Errorf("logged trick: done=%v bar=%v, want done without a bar", v.Done, v.Bar)
	}
	if v := entryView(entry(other), nil, logged); v.Done {
		t.Error("a log of another trick completed this entry")
	}
	if v := entryView(entry(trick), nil, nil); v.Done {
		t.Error("an entry with no log was done")
	}
	if v := entryView(entry(pgtype.UUID{}), nil, logged); v.Done {
		t.Error("a note or empty slot was done by someone else's log")
	}
}
