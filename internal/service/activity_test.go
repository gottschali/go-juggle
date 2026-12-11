package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
)

func TestStreak(t *testing.T) {
	today := time.Date(2026, 10, 5, 0, 0, 0, 0, time.UTC)
	// ago lists active days as how many days before today they are,
	// newest first.
	ago := func(offsets ...int) []string {
		days := make([]string, len(offsets))
		for i, n := range offsets {
			days[i] = today.AddDate(0, 0, -n).Format(dateLayout)
		}
		return days
	}
	tests := []struct {
		name string
		days []string
		want Streak
	}{
		{"nothing yet", nil, Streak{}},
		{"just today", ago(0), Streak{Current: 1, Longest: 1, PracticedToday: true}},
		{"three days up to today", ago(0, 1, 2, 15), Streak{Current: 3, Longest: 3, PracticedToday: true}},
		{"alive until today is over", ago(1, 2), Streak{Current: 2, Longest: 2}},
		{"broken by a missed day", ago(2, 3, 4, 5), Streak{Current: 0, Longest: 4}},
		{"longest is an older run", ago(0, 25, 26, 27), Streak{Current: 1, Longest: 3, PracticedToday: true}},
		{"a day in the future is ignored", ago(-1, 0), Streak{Current: 1, Longest: 1, PracticedToday: true}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := streak(tt.days, today.Format(dateLayout))
			assert.Equal(t, tt.want, got)
		})
	}

	// Across a month boundary.
	got := streak([]string{"2026-10-01", "2026-09-30", "2026-09-29"}, "2026-10-01")
	assert.Equal(t, 3, got.Current)
}

// Days are counted in the user's time zone: a log just before midnight
// UTC lands on the next day in Zurich.
func TestStatsService_ActivityTimeZones(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	owner := createTestUser(t, q)
	trick, _, err := NewTrickService(q, pool).ForSiteswap(ctx, owner.ID, "3")
	require.NoError(t, err)
	logs := NewPracticeLogService(q, pool)
	sessions := NewPracticeSessionService(pool, q)
	log := func(at time.Time, metric dbgen.Metric, value float64) {
		t.Helper()
		must.OK(logs.Create(ctx, owner.ID, CreateLogParams{
			ID: newTestUUID(t), TrickID: trick.ID, Metric: metric, Grain: dbgen.GrainObservation,
			Attempts: 1, SumValue: &value, MaxValue: &value, MinValue: &value, PerformedAt: at,
		}))(t, "log")
	}
	log(time.Date(2026, 3, 10, 23, 30, 0, 0, time.UTC), dbgen.MetricCatches, 30)
	log(time.Date(2026, 3, 12, 12, 0, 0, 0, time.UTC), dbgen.MetricDuration, 120)
	session, err := sessions.Create(ctx, owner.ID, newTestUUID(t), time.Date(2026, 3, 12, 11, 0, 0, 0, time.UTC), nil, nil)
	require.NoError(t, err)
	must.OK(sessions.End(ctx, owner.ID, session.ID, time.Date(2026, 3, 12, 11, 45, 0, 0, time.UTC)))(t)

	stats := NewStatsService(q)
	zurich, err := time.LoadLocation("Europe/Zurich")
	require.NoError(t, err)
	from, to := time.Date(2026, 3, 1, 0, 0, 0, 0, time.UTC), time.Date(2026, 3, 31, 0, 0, 0, 0, time.UTC)
	got, err := stats.Activity(ctx, owner.ID, zurich, from, to)
	require.NoError(t, err, "Activity")
	want := []DayActivity{
		{Date: "2026-03-11", Logs: 1},
		// The 45-minute session outweighs the 2 logged minutes inside it.
		{Date: "2026-03-12", Logs: 1, Sessions: 1, Seconds: 45 * 60},
	}
	assert.Equal(t, want, got)
	inUTC, err := stats.Activity(ctx, owner.ID, time.UTC, from, to)
	require.NoError(t, err)
	assert.Len(t, inUTC, 2, "Activity in UTC = %+v, %v; want the first log on 2026-03-10", inUTC, err)
	assert.Equal(t, "2026-03-10", inUTC[0].Date, "Activity in UTC = %+v, %v; want the first log on 2026-03-10", inUTC, err)

	st := must.OK(stats.Streak(ctx, owner.ID, zurich, time.Date(2026, 3, 13, 9, 0, 0, 0, zurich)))(t, "Streak")
	wantStreak := Streak{Current: 2, Longest: 2}
	assert.Equal(t, wantStreak, st)
}
