package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"
)

func catchesBar(target float64) Bar {
	return Bar{Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatBest, Comparator: dbgen.ComparatorGte, Target: target}
}

func TestBarValidate(t *testing.T) {
	tests := []struct {
		name string
		edit func(*Bar)
		ok   bool
	}{
		{"a plain bar", func(*Bar) {}, true},
		{"a time budget", func(b *Bar) { b.Metric, b.Comparator = dbgen.MetricDuration, dbgen.ComparatorLte }, true},
		{"a count of attempts", func(b *Bar) { b.Stat, b.Target = dbgen.CriterionStatCount, 10 }, true},
		{"an unknown metric", func(b *Bar) { b.Metric = "balls" }, false},
		{"an unknown stat", func(b *Bar) { b.Stat = "median" }, false},
		{"an unknown comparator", func(b *Bar) { b.Comparator = "eq" }, false},
		{"a zero target", func(b *Bar) { b.Target = 0 }, false},
		{"a negative target", func(b *Bar) { b.Target = -5 }, false},
		{"half an attempt", func(b *Bar) { b.Stat, b.Target = dbgen.CriterionStatCount, 2.5 }, false},
		{"a fractional best is fine", func(b *Bar) { b.Target = 2.5 }, true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			bar := catchesBar(50)
			tc.edit(&bar)
			err := bar.Validate()
			if tc.ok {
				assert.NoError(t, err)
			} else {
				assert.ErrorIs(t, err, ErrInvalidCriterion)
			}
		})
	}
}

func TestNullHandSide(t *testing.T) {
	assert.Equal(t, dbgen.NullHandSide{}, nullHandSide(nil), "no side is a SQL null")
	left := dbgen.HandSideLeft
	assert.Equal(t, dbgen.NullHandSide{HandSide: left, Valid: true}, nullHandSide(&left))
}

type criterionFixture struct {
	q        *dbgen.Queries
	criteria *CriterionService
	tricks   *TrickService
	logs     *PracticeLogService
	owner    pgtype.UUID
	trick    pgtype.UUID
}

func newCriterionFixture(t *testing.T) criterionFixture {
	t.Helper()
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	owner := createTestUser(t, q)
	trick := must.OK(tricks.Create(context.Background(), owner.ID, newTestUUID(t), named("criterion")))(t, "create trick")
	return criterionFixture{q, NewCriterionService(q, tricks), tricks, NewPracticeLogService(q, pool), owner.ID, trick.ID}
}

func TestCriterionService_SetReplacesTheBar(t *testing.T) {
	f := newCriterionFixture(t)
	ctx := context.Background()

	_, err := f.criteria.Get(ctx, f.owner, f.trick)
	require.ErrorIs(t, err, ErrNotFound, "most tricks have no bar")

	first := must.OK(f.criteria.Set(ctx, f.owner, newTestUUID(t), f.trick, catchesBar(50)))(t, "set")
	second := must.OK(f.criteria.Set(ctx, f.owner, newTestUUID(t), f.trick, catchesBar(80)))(t, "set again")
	assert.Equal(t, first.ID, second.ID, "setting a bar again edits the one that is there")

	got := must.OK(f.criteria.Get(ctx, f.owner, f.trick))(t, "get")
	assert.InDelta(t, 80, *numericToFloat64(got.Target), 1e-9)
	all := must.OK(f.criteria.List(ctx, f.owner))(t, "list")
	assert.Len(t, all, 1)
}

func TestCriterionService_SetRefusesWhatItCannotMean(t *testing.T) {
	f := newCriterionFixture(t)
	ctx := context.Background()

	_, err := f.criteria.Set(ctx, f.owner, newTestUUID(t), f.trick, catchesBar(0))
	assert.ErrorIs(t, err, ErrInvalidCriterion)
}

func TestCriterionService_Delete(t *testing.T) {
	f := newCriterionFixture(t)
	ctx := context.Background()
	must.OK(f.criteria.Set(ctx, f.owner, newTestUUID(t), f.trick, catchesBar(50)))(t, "set")

	require.NoError(t, f.criteria.Delete(ctx, f.owner, f.trick))
	_, err := f.criteria.Get(ctx, f.owner, f.trick)
	require.ErrorIs(t, err, ErrNotFound)
	assert.Empty(t, must.OK(f.criteria.List(ctx, f.owner))(t, "list"))
	require.NoError(t, f.criteria.Delete(ctx, f.owner, f.trick), "deleting a bar that is gone is not an error")

	// It can be set again afterwards.
	must.OK(f.criteria.Set(ctx, f.owner, newTestUUID(t), f.trick, catchesBar(60)))(t, "set after delete")
}

// logSessionless logs one observation outside any session, which the
// suggestion counts as a session of its own.
func (f criterionFixture) logSessionless(t *testing.T, metric dbgen.Metric, value float64, side dbgen.NullHandSide) {
	t.Helper()
	must.OK(f.logs.Create(context.Background(), f.owner, CreateLogParams{
		ID: newTestUUID(t), TrickID: f.trick, Metric: metric, Grain: dbgen.GrainObservation, Attempts: 1,
		SumValue: &value, MaxValue: &value, MinValue: &value, PerformedAt: time.Now(), Side: side,
	}))(t, "log %v", value)
}

func TestCriterionService_Suggest(t *testing.T) {
	f := newCriterionFixture(t)
	ctx := context.Background()
	none := dbgen.NullHandSide{}

	suggestion := must.OK(f.criteria.Suggest(ctx, f.owner, f.trick, nil))(t, "suggest")
	assert.Nil(t, suggestion, "nothing logged, nothing to suggest")

	f.logSessionless(t, dbgen.MetricCatches, 10, none)
	f.logSessionless(t, dbgen.MetricCatches, 20, none)
	suggestion = must.OK(f.criteria.Suggest(ctx, f.owner, f.trick, nil))(t, "suggest")
	assert.Nil(t, suggestion, "two sessions say more about luck than about the trick")

	f.logSessionless(t, dbgen.MetricCatches, 31, none)
	suggestion = must.OK(f.criteria.Suggest(ctx, f.owner, f.trick, nil))(t, "suggest")
	require.NotNil(t, suggestion)
	assert.Equal(t, catchesBar(20), suggestion.Bar, "the median of 10, 20 and 31, which is a bar a typical session clears")
	assert.EqualValues(t, 3, suggestion.Sessions)
	assert.InDelta(t, 31, suggestion.Best, 1e-9)
	assert.InDelta(t, 20, suggestion.Typical, 1e-9)

	// A metric with more sessions behind it is the one suggested.
	for _, secs := range []float64{60, 90, 120, 150} {
		f.logSessionless(t, dbgen.MetricDuration, secs, none)
	}
	suggestion = must.OK(f.criteria.Suggest(ctx, f.owner, f.trick, nil))(t, "suggest")
	require.NotNil(t, suggestion)
	assert.Equal(t, dbgen.MetricDuration, suggestion.Bar.Metric)
	assert.InDelta(t, 105, suggestion.Bar.Target, 1e-9, "the median of four, whole seconds")

	// Logs without a side are not logs of the left hand.
	left := dbgen.HandSideLeft
	suggestion = must.OK(f.criteria.Suggest(ctx, f.owner, f.trick, &left))(t, "suggest left")
	assert.Nil(t, suggestion)
}

func TestCriterionService_NeedsAReadableTrick(t *testing.T) {
	f := newCriterionFixture(t)
	stranger := createTestUser(t, f.q)

	_, err := f.criteria.Suggest(context.Background(), stranger.ID, f.trick, nil)
	require.ErrorIs(t, err, ErrNotFound, "someone else's private trick is not theirs to read")
	_, err = f.criteria.Set(context.Background(), stranger.ID, newTestUUID(t), f.trick, catchesBar(10))
	assert.ErrorIs(t, err, ErrNotFound)
}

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
			got := preferredSuggestion(tc.sessions, tc.metric, tc.bestSessions, tc.bestMetric)
			assert.Equal(t, tc.want, got, "preferredSuggestion(%d, %s, %d, %s) = %v, want %v", tc.sessions, tc.metric, tc.bestSessions, tc.bestMetric, got, tc.want)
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
			assert.NotEqual(t, backward, forward)
		}
	}
}
