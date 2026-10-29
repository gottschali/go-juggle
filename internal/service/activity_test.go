package service

import (
	"context"
	"slices"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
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
			if got := streak(tt.days, today.Format(dateLayout)); got != tt.want {
				t.Errorf("streak = %+v, want %+v", got, tt.want)
			}
		})
	}

	// Across a month boundary.
	if got := streak([]string{"2026-10-01", "2026-09-30", "2026-09-29"}, "2026-10-01"); got.Current != 3 {
		t.Errorf("streak across months = %+v, want current 3", got)
	}
}

// Days are counted in the user's time zone: a log just before midnight
// UTC lands on the next day in Zurich.
func TestStatsService_ActivityTimeZones(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	owner := createTestUser(t, q)
	trick, _, err := NewTrickService(q, pool).ForSiteswap(ctx, owner.ID, "3")
	if err != nil {
		t.Fatal(err)
	}
	logs := NewPracticeLogService(q)
	sessions := NewPracticeSessionService(pool, q)
	log := func(at time.Time, metric dbgen.Metric, value float64) {
		t.Helper()
		if _, err := logs.Create(ctx, owner.ID, CreateLogParams{
			ID: newTestUUID(t), TrickID: trick.ID, Metric: metric, Grain: dbgen.GrainObservation,
			Attempts: 1, SumValue: &value, MaxValue: &value, MinValue: &value, PerformedAt: at,
		}); err != nil {
			t.Fatalf("log: %v", err)
		}
	}
	log(time.Date(2026, 3, 10, 23, 30, 0, 0, time.UTC), dbgen.MetricCatches, 30)
	log(time.Date(2026, 3, 12, 12, 0, 0, 0, time.UTC), dbgen.MetricDuration, 120)
	session, err := sessions.Create(ctx, owner.ID, newTestUUID(t), time.Date(2026, 3, 12, 11, 0, 0, 0, time.UTC), nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := sessions.End(ctx, owner.ID, session.ID, time.Date(2026, 3, 12, 11, 45, 0, 0, time.UTC)); err != nil {
		t.Fatal(err)
	}

	stats := NewStatsService(q)
	zurich, err := time.LoadLocation("Europe/Zurich")
	if err != nil {
		t.Fatal(err)
	}
	from, to := time.Date(2026, 3, 1, 0, 0, 0, 0, time.UTC), time.Date(2026, 3, 31, 0, 0, 0, 0, time.UTC)
	got, err := stats.Activity(ctx, owner.ID, zurich, from, to)
	if err != nil {
		t.Fatalf("Activity: %v", err)
	}
	want := []DayActivity{
		{Date: "2026-03-11", Logs: 1},
		// The 45-minute session outweighs the 2 logged minutes inside it.
		{Date: "2026-03-12", Logs: 1, Sessions: 1, Seconds: 45 * 60},
	}
	if !slices.Equal(got, want) {
		t.Errorf("Activity in Zurich = %+v, want %+v", got, want)
	}
	inUTC, err := stats.Activity(ctx, owner.ID, time.UTC, from, to)
	if err != nil || len(inUTC) != 2 || inUTC[0].Date != "2026-03-10" {
		t.Errorf("Activity in UTC = %+v, %v; want the first log on 2026-03-10", inUTC, err)
	}

	st, err := stats.Streak(ctx, owner.ID, zurich, time.Date(2026, 3, 13, 9, 0, 0, 0, zurich))
	if err != nil {
		t.Fatalf("Streak: %v", err)
	}
	if want := (Streak{Current: 2, Longest: 2}); st != want {
		t.Errorf("Streak = %+v, want %+v", st, want)
	}
}
