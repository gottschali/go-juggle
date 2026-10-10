package service

import (
	"context"
	"fmt"
	"math"
	"slices"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

// GoalView is a goal plus how far along it is, from the owner's logs.
type GoalView struct {
	dbgen.Goal
	// Current is the goal's stat over the owner's logs for its trick and
	// metric (all time, on its side if it has one), nil before anything
	// was logged.
	Current *float64
	// Progress is how close Current is to the target, from 0 to 1; 1 once
	// achieved.
	Progress float64
	// Achieved is true once the goal was marked achieved or Current meets
	// the target.
	Achieved bool
}

// WithProgress attaches each goal's progress, reading the stats of every
// trick (and side) involved once.
func (s *GoalService) WithProgress(ctx context.Context, owner pgtype.UUID, goals []dbgen.Goal) ([]GoalView, error) {
	type key struct {
		trick pgtype.UUID
		side  dbgen.NullHandSide
	}
	stats := map[key][]dbgen.TrickStatsRow{}
	for _, g := range goals {
		k := key{g.TrickID, g.Side}
		if _, ok := stats[k]; ok {
			continue
		}
		rows, err := s.trickStats(ctx, owner, g.TrickID, g.Side)
		if err != nil {
			return nil, err
		}
		stats[k] = rows
	}
	views := make([]GoalView, len(goals))
	for i, g := range goals {
		views[i] = goalProgress(g, stats[key{g.TrickID, g.Side}])
	}
	return views, nil
}

// trickStats is the owner's per-metric stats on a trick, over the logs on
// side only when it is set.
func (s *GoalService) trickStats(ctx context.Context, owner, trickID pgtype.UUID, side dbgen.NullHandSide) ([]dbgen.TrickStatsRow, error) {
	if !side.Valid {
		rows, err := s.q.TrickStats(ctx, dbgen.TrickStatsParams{TrickID: trickID, UserID: owner})
		if err != nil {
			return nil, fmt.Errorf("goal: trick stats: %w", err)
		}
		return rows, nil
	}
	sided, err := s.q.TrickSideStats(ctx, dbgen.TrickSideStatsParams{TrickID: trickID, UserID: owner, Side: side})
	if err != nil {
		return nil, fmt.Errorf("goal: trick side stats: %w", err)
	}
	rows := make([]dbgen.TrickStatsRow, len(sided))
	for i, r := range sided {
		rows[i] = dbgen.TrickStatsRow(r)
	}
	return rows, nil
}

// goalProgress evaluates a goal against its trick's per-metric stats. A
// custom goal has no stat to meet: it is done once ticked off, and not at
// all before.
func goalProgress(g dbgen.Goal, stats []dbgen.TrickStatsRow) GoalView {
	view := GoalView{Goal: g}
	if !g.Metric.Valid {
		if g.AchievedAt.Valid {
			view.Achieved, view.Progress = true, 1
		}
		return view
	}
	for _, st := range stats {
		if st.Metric != g.Metric.Metric {
			continue
		}
		switch g.Stat.GoalStat {
		case dbgen.GoalStatBest:
			view.Current = numericToFloat64(st.Best)
		case dbgen.GoalStatMean:
			view.Current = numericToFloat64(st.Mean)
		case dbgen.GoalStatTotal:
			view.Current = numericToFloat64(st.TotalValue)
			if view.Current == nil {
				// Logs without values still count as attempts.
				attempts := float64(st.TotalAttempts)
				view.Current = &attempts
			}
		}
	}
	target := 0.0
	if t := numericToFloat64(g.Target); t != nil {
		target = *t
	}

	switch {
	case g.AchievedAt.Valid:
		view.Achieved = true
	case view.Current == nil:
	case g.Comparator.Comparator == dbgen.ComparatorGte:
		view.Achieved = *view.Current >= target
	case g.Comparator.Comparator == dbgen.ComparatorLte:
		view.Achieved = *view.Current <= target
	}

	switch {
	case view.Achieved:
		view.Progress = 1
	case view.Current == nil:
		view.Progress = 0
	case g.Comparator.Comparator == dbgen.ComparatorGte && target > 0:
		view.Progress = clamp01(*view.Current / target)
	case g.Comparator.Comparator == dbgen.ComparatorLte && *view.Current > 0:
		// Lower is better: halfway there at twice the target.
		view.Progress = clamp01(target / *view.Current)
	}
	return view
}

// GoalAchievement is an achieved goal and when it was achieved.
type GoalAchievement struct {
	Goal GoalView
	At   time.Time
}

// Achievements returns owner's achieved goals with when each was achieved:
// when it was ticked off, or for a goal its logs meet, the log from which
// on they have met it.
func (s *GoalService) Achievements(ctx context.Context, owner pgtype.UUID) ([]GoalAchievement, error) {
	goals, err := s.ListByUser(ctx, owner)
	if err != nil {
		return nil, err
	}
	views, err := s.WithProgress(ctx, owner, goals)
	if err != nil {
		return nil, err
	}
	logs := map[pgtype.UUID][]dbgen.PracticeLog{}
	var out []GoalAchievement
	for _, g := range views {
		if !g.Achieved {
			continue
		}
		if g.AchievedAt.Valid {
			out = append(out, GoalAchievement{Goal: g, At: g.AchievedAt.Time})
			continue
		}
		trickLogs, ok := logs[g.TrickID]
		if !ok {
			// Newest first from the query; achievedSince wants oldest first.
			trickLogs, err = s.q.ListLogsByTrick(ctx, dbgen.ListLogsByTrickParams{TrickID: g.TrickID, UserID: owner, Limit: 100_000})
			if err != nil {
				return nil, fmt.Errorf("goal: achievements: %w", err)
			}
			slices.Reverse(trickLogs)
			logs[g.TrickID] = trickLogs
		}
		if at, ok := achievedSince(g.Goal, trickLogs); ok {
			out = append(out, GoalAchievement{Goal: g, At: at})
		}
	}
	return out, nil
}

// achievedSince replays a stat goal's logs (oldest first; on its side, if
// it has one) and returns the time of the log from which on its stat has
// met the target: for best and total the first log to reach it, for a
// mean the last time it climbed back over. False when the logs don't meet
// it now.
func achievedSince(g dbgen.Goal, logs []dbgen.PracticeLog) (time.Time, bool) {
	if !g.Metric.Valid {
		return time.Time{}, false
	}
	target := 0.0
	if t := numericToFloat64(g.Target); t != nil {
		target = *t
	}
	var attempts int64
	var sum, best *float64
	var since time.Time
	met := false
	for _, l := range logs {
		if l.Metric != g.Metric.Metric || (g.Side.Valid && l.Side != g.Side) {
			continue
		}
		attempts += int64(l.Attempts)
		sum = addOptional(sum, numericToFloat64(l.SumValue))
		best = pickOptional(best, numericToFloat64(l.MaxValue), math.Max)
		var current *float64
		switch g.Stat.GoalStat {
		case dbgen.GoalStatBest:
			current = best
		case dbgen.GoalStatMean:
			if sum != nil {
				mean := *sum / float64(attempts)
				current = &mean
			}
		case dbgen.GoalStatTotal:
			current = sum
			if current == nil {
				n := float64(attempts)
				current = &n
			}
		}
		now := current != nil && ((g.Comparator.Comparator == dbgen.ComparatorGte && *current >= target) ||
			(g.Comparator.Comparator == dbgen.ComparatorLte && *current <= target))
		if now && !met {
			since = l.PerformedAt.Time
		}
		met = now
	}
	return since, met
}

func clamp01(f float64) float64 {
	return max(0, min(1, f))
}

// ProjectCompletion summarises a project's goals two ways: Total counts
// only achieved goals (half the goals achieved is 0.5), Relative averages
// each goal's progress (one achieved, one halfway is 0.75).
type ProjectCompletion struct {
	Goals    int
	Achieved int
	Total    float64
	Relative float64
}

// Completed reports whether every goal is achieved (and there is one).
func (c ProjectCompletion) Completed() bool {
	return c.Goals > 0 && c.Achieved == c.Goals
}

func projectCompletion(goals []GoalView) ProjectCompletion {
	c := ProjectCompletion{Goals: len(goals)}
	if len(goals) == 0 {
		return c
	}
	sum := 0.0
	for _, g := range goals {
		if g.Achieved {
			c.Achieved++
		}
		sum += g.Progress
	}
	c.Total = float64(c.Achieved) / float64(len(goals))
	c.Relative = sum / float64(len(goals))
	return c
}
