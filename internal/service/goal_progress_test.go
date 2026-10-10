package service

import (
	"math"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

func num(t *testing.T, f float64) pgtype.Numeric {
	t.Helper()
	n, err := numericFromFloat64(f)
	if err != nil {
		t.Fatal(err)
	}
	return n
}

func TestGoalProgress(t *testing.T) {
	catches := func(best, mean, total float64) []dbgen.TrickStatsRow {
		return []dbgen.TrickStatsRow{{Metric: dbgen.MetricCatches, TotalAttempts: 3, Best: num(t, best), Mean: num(t, mean), TotalValue: num(t, total)}}
	}
	goal := func(stat dbgen.GoalStat, cmp dbgen.Comparator, target float64) dbgen.Goal {
		return dbgen.Goal{
			Metric:     dbgen.NullMetric{Metric: dbgen.MetricCatches, Valid: true},
			Stat:       dbgen.NullGoalStat{GoalStat: stat, Valid: true},
			Comparator: dbgen.NullComparator{Comparator: cmp, Valid: true},
			Target:     num(t, target),
		}
	}
	tests := []struct {
		name         string
		goal         dbgen.Goal
		stats        []dbgen.TrickStatsRow
		wantProgress float64
		wantAchieved bool
		wantCurrent  *float64
	}{
		{"no logs", goal(dbgen.GoalStatBest, dbgen.ComparatorGte, 100), nil, 0, false, nil},
		{"best halfway", goal(dbgen.GoalStatBest, dbgen.ComparatorGte, 100), catches(50, 20, 90), 0.5, false, ptr(50.0)},
		{"best reached", goal(dbgen.GoalStatBest, dbgen.ComparatorGte, 100), catches(140, 20, 300), 1, true, ptr(140.0)},
		{"mean", goal(dbgen.GoalStatMean, dbgen.ComparatorGte, 40), catches(50, 20, 90), 0.5, false, ptr(20.0)},
		{"total", goal(dbgen.GoalStatTotal, dbgen.ComparatorGte, 1000), catches(50, 20, 250), 0.25, false, ptr(250.0)},
		{"lower is better, not yet", goal(dbgen.GoalStatBest, dbgen.ComparatorLte, 10), catches(40, 20, 90), 0.25, false, ptr(40.0)},
		{"lower is better, reached", goal(dbgen.GoalStatBest, dbgen.ComparatorLte, 10), catches(8, 8, 8), 1, true, ptr(8.0)},
		{"other metric only", goal(dbgen.GoalStatBest, dbgen.ComparatorGte, 60), []dbgen.TrickStatsRow{{Metric: dbgen.MetricDuration, Best: num(t, 90)}}, 0, false, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := goalProgress(tt.goal, tt.stats)
			if math.Abs(got.Progress-tt.wantProgress) > 1e-9 || got.Achieved != tt.wantAchieved {
				t.Errorf("progress, achieved = %v, %v; want %v, %v", got.Progress, got.Achieved, tt.wantProgress, tt.wantAchieved)
			}
			if (got.Current == nil) != (tt.wantCurrent == nil) || (got.Current != nil && *got.Current != *tt.wantCurrent) {
				t.Errorf("current = %v, want %v", got.Current, tt.wantCurrent)
			}
		})
	}

	// Marked achieved by hand counts even without a log backing it.
	marked := goal(dbgen.GoalStatBest, dbgen.ComparatorGte, 100)
	marked.AchievedAt = pgtype.Timestamptz{Valid: true}
	if got := goalProgress(marked, nil); !got.Achieved || got.Progress != 1 {
		t.Errorf("marked achieved = %+v, want achieved with progress 1", got)
	}

	// A custom goal ignores the logs: only ticking it off achieves it.
	custom := dbgen.Goal{Description: pgtype.Text{String: "PLZ Challenge 1663", Valid: true}}
	if got := goalProgress(custom, catches(1000, 500, 5000)); got.Achieved || got.Progress != 0 || got.Current != nil {
		t.Errorf("custom goal with logs = %+v, want open with no current value", got)
	}
	custom.AchievedAt = pgtype.Timestamptz{Valid: true}
	if got := goalProgress(custom, nil); !got.Achieved || got.Progress != 1 {
		t.Errorf("ticked custom goal = %+v, want achieved with progress 1", got)
	}
}

// The example from the projects feature: two goals of 100 catches, with
// 140 and 50 caught, are half complete in total but 75% of the way there.
func TestProjectCompletion(t *testing.T) {
	c := projectCompletion([]GoalView{{Achieved: true, Progress: 1}, {Progress: 0.5}})
	if c.Total != 0.5 || c.Relative != 0.75 || c.Completed() {
		t.Errorf("completion = %+v (completed %v), want total 0.5, relative 0.75, not completed", c, c.Completed())
	}
	if done := projectCompletion([]GoalView{{Achieved: true, Progress: 1}}); !done.Completed() {
		t.Errorf("all goals achieved should complete the project: %+v", done)
	}
	if empty := projectCompletion(nil); empty.Completed() {
		t.Error("a project without goals isn't completed")
	}
}

func TestAchievedSince(t *testing.T) {
	day := func(d int) time.Time { return time.Date(2026, 10, d, 12, 0, 0, 0, time.UTC) }
	catch := func(d int, v float64) dbgen.PracticeLog {
		return dbgen.PracticeLog{
			Metric: dbgen.MetricCatches, Attempts: 1, SumValue: num(t, v), MaxValue: num(t, v), MinValue: num(t, v),
			PerformedAt: pgtype.Timestamptz{Time: day(d), Valid: true},
		}
	}
	goal := func(stat dbgen.GoalStat, target float64) dbgen.Goal {
		return dbgen.Goal{
			Metric:     dbgen.NullMetric{Metric: dbgen.MetricCatches, Valid: true},
			Stat:       dbgen.NullGoalStat{GoalStat: stat, Valid: true},
			Comparator: dbgen.NullComparator{Comparator: dbgen.ComparatorGte, Valid: true},
			Target:     num(t, target),
		}
	}
	logs := []dbgen.PracticeLog{catch(1, 10), catch(2, 30), catch(3, 5), catch(4, 40)}
	tests := []struct {
		name   string
		goal   dbgen.Goal
		want   time.Time
		wantOK bool
	}{
		{"best: the first log to reach it", goal(dbgen.GoalStatBest, 25), day(2), true},
		{"total: the log that brings the sum there", goal(dbgen.GoalStatTotal, 45), day(3), true},
		// Means 10, 20, 15, 21.25: over 18 on day 2, under on day 3, over again on day 4.
		{"mean: the last climb over", goal(dbgen.GoalStatMean, 18), day(4), true},
		{"not met", goal(dbgen.GoalStatBest, 100), time.Time{}, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, ok := achievedSince(tt.goal, logs)
			if ok != tt.wantOK || !got.Equal(tt.want) {
				t.Errorf("achievedSince = %v, %v; want %v, %v", got, ok, tt.want, tt.wantOK)
			}
		})
	}
}
