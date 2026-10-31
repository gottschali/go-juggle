package service

import (
	"math"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"
)

func num(t *testing.T, f float64) pgtype.Numeric {
	t.Helper()
	n := must.OK(numericFromFloat64(f))(t)
	return n
}

func TestGoalProgress(t *testing.T) {
	catches := func(best, mean, total float64) []dbgen.TrickStatsRow {
		return []dbgen.TrickStatsRow{{
			Metric: dbgen.MetricCatches, TotalAttempts: 3, Best: num(t, best), Mean: num(t, mean), TotalValue: num(t, total),
			AloneAttempts: 3, AloneBest: num(t, best), AloneTotal: num(t, total),
		}}
	}
	goal := func(stat dbgen.GoalStat, target float64) dbgen.Goal {
		return dbgen.Goal{
			Metric: dbgen.NullMetric{Metric: dbgen.MetricCatches, Valid: true},
			Stat:   dbgen.NullGoalStat{GoalStat: stat, Valid: true},
			Target: num(t, target),
		}
	}
	durations := func(best, total float64, attempts int64) []dbgen.TrickStatsRow {
		return []dbgen.TrickStatsRow{{
			Metric: dbgen.MetricDuration, TotalAttempts: attempts, Best: num(t, best), TotalValue: num(t, total),
			AloneAttempts: attempts, AloneBest: num(t, best), AloneTotal: num(t, total),
		}}
	}
	tests := []struct {
		name  string
		goal  dbgen.Goal
		stats []dbgen.TrickStatsRow
		// rate is the trick's catches per minute; 0 for a trick with no
		// conversion, which is how every pre-#203 case reads.
		rate          float64
		wantProgress  float64
		wantAchieved  bool
		wantCurrent   *float64
		wantEstimated bool
	}{
		{"no logs", goal(dbgen.GoalStatBest, 100), nil, 0, 0, false, nil, false},
		{"best halfway", goal(dbgen.GoalStatBest, 100), catches(50, 20, 90), 0, 0.5, false, new(50.0), false},
		{"best reached", goal(dbgen.GoalStatBest, 100), catches(140, 20, 300), 0, 1, true, new(140.0), false},
		{"mean", goal(dbgen.GoalStatMean, 40), catches(50, 20, 90), 0, 0.5, false, new(20.0), false},
		{"total", goal(dbgen.GoalStatTotal, 1000), catches(50, 20, 250), 0, 0.25, false, new(250.0), false},
		{"other metric, no rate to read it with", goal(dbgen.GoalStatBest, 60), durations(90, 90, 1), 0, 0, false, nil, false},
		// #203: at 160 catches a minute, 90 seconds of juggling is an
		// estimated 240 catches, which meets a 100-catch goal.
		{"duration meets a catches goal", goal(dbgen.GoalStatBest, 100), durations(90, 90, 1), 160, 1, true, new(240.0), true},
		{"a run too short to convert is not read", goal(dbgen.GoalStatBest, 100), durations(5, 5, 1), 160, 0, false, nil, false},
		{"the better of the two counts", goal(dbgen.GoalStatBest, 300), append(catches(260, 100, 500), durations(60, 60, 1)...), 160, 260.0 / 300, false, new(260.0), false},
		{"a total adds the converted runs", goal(dbgen.GoalStatTotal, 1000), append(catches(50, 20, 250), durations(120, 120, 2)...), 160, 0.57, false, new(570.0), true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := goalProgress(tt.goal, tt.stats, tt.rate)
			assert.LessOrEqual(t, math.Abs(got.Progress-tt.wantProgress), 1e-9, "progress, achieved = %v, %v; want %v, %v", got.Progress, got.Achieved, tt.wantProgress, tt.wantAchieved)
			assert.Equal(t, tt.wantAchieved, got.Achieved, "progress, achieved = %v, %v; want %v, %v", got.Progress, got.Achieved, tt.wantProgress, tt.wantAchieved)
			if (got.Current == nil) != (tt.wantCurrent == nil) || (got.Current != nil && *got.Current != *tt.wantCurrent) {
				t.Errorf("current = %v, want %v", got.Current, tt.wantCurrent)
			}
			assert.Equal(t, tt.wantEstimated, got.Estimated)
		})
	}

	// Marked achieved by hand counts even without a log backing it.
	marked := goal(dbgen.GoalStatBest, 100)
	marked.AchievedAt = pgtype.Timestamptz{Valid: true}
	got := goalProgress(marked, nil, 0)
	assert.True(t, got.Achieved)
	assert.InDelta(t, 1, got.Progress, 1e-9)

	// A custom goal ignores the logs: only ticking it off achieves it.
	custom := dbgen.Goal{Description: pgtype.Text{String: "PLZ Challenge 1663", Valid: true}}
	got = goalProgress(custom, catches(1000, 500, 5000), 0)
	assert.False(t, got.Achieved)
	assert.InDelta(t, 0, got.Progress, 1e-9)
	assert.Nil(t, got.Current)
	custom.AchievedAt = pgtype.Timestamptz{Valid: true}
	got = goalProgress(custom, nil, 0)
	assert.True(t, got.Achieved)
	assert.InDelta(t, 1, got.Progress, 1e-9)
}

// The example from the projects feature: two goals of 100 catches, with
// 140 and 50 caught, are half complete in total but 75% of the way there.
func TestGoalCompletion(t *testing.T) {
	c := goalCompletion([]GoalView{{Achieved: true, Progress: 1}, {Progress: 0.5}})
	assert.InDelta(t, 0.5, c.Total, 1e-9, "completion = %+v (completed %v), want total 0.5, relative 0.75, not completed", c, c.Completed())
	assert.InDelta(t, 0.75, c.Relative, 1e-9, "completion = %+v (completed %v), want total 0.5, relative 0.75, not completed", c, c.Completed())
	assert.False(t, c.Completed())
	done := goalCompletion([]GoalView{{Achieved: true, Progress: 1}})
	assert.True(t, done.Completed())
	empty := goalCompletion(nil)
	assert.False(t, empty.Completed(), "a project without goals isn't completed")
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
			Metric: dbgen.NullMetric{Metric: dbgen.MetricCatches, Valid: true},
			Stat:   dbgen.NullGoalStat{GoalStat: stat, Valid: true},
			Target: num(t, target),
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
			got, ok := achievedSince(tt.goal, logs, 0)
			assert.Equal(t, tt.wantOK, ok, "achievedSince = %v, %v; want %v, %v", got, ok, tt.want, tt.wantOK)
			assert.True(t, got.Equal(tt.want), "achievedSince = %v, %v; want %v, %v", got, ok, tt.want, tt.wantOK)
		})
	}
}

// #203: a run entered as a duration counts towards a catches goal, from
// the day it was logged, once there is a rate to read it with.
func TestAchievedSinceOtherMetric(t *testing.T) {
	day := func(d int) time.Time { return time.Date(2026, 10, d, 12, 0, 0, 0, time.UTC) }
	log := func(d int, metric dbgen.Metric, v float64) dbgen.PracticeLog {
		return dbgen.PracticeLog{
			Metric: metric, Attempts: 1, SumValue: num(t, v), MaxValue: num(t, v), MinValue: num(t, v),
			PerformedAt: pgtype.Timestamptz{Time: day(d), Valid: true},
		}
	}
	goal := dbgen.Goal{
		Metric: dbgen.NullMetric{Metric: dbgen.MetricCatches, Valid: true},
		Stat:   dbgen.NullGoalStat{GoalStat: dbgen.GoalStatBest, Valid: true},
		Target: num(t, 100),
	}
	// 40 catches, then 8 seconds (too short to read), then a minute: at
	// 160 catches a minute that minute is an estimated 160 catches.
	logs := []dbgen.PracticeLog{
		log(1, dbgen.MetricCatches, 40),
		log(2, dbgen.MetricDuration, 8),
		log(3, dbgen.MetricDuration, 60),
	}
	got, ok := achievedSince(goal, logs, 160)
	assert.True(t, ok, "achievedSince with a rate = %v, %v; want %v, true", got, ok, day(3))
	assert.True(t, got.Equal(day(3)), "achievedSince with a rate = %v, %v; want %v, true", got, ok, day(3))
	_, ok = achievedSince(goal, logs, 0)
	assert.False(t, ok, "without a rate the duration logs say nothing about a catches goal")
}
