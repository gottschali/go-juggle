package service

import (
	"context"
	"fmt"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

// GoalView is a goal plus how far along it is, from the owner's logs.
type GoalView struct {
	dbgen.Goal
	// Current is the goal's stat over the owner's logs for its trick and
	// metric (all time), nil before anything was logged.
	Current *float64
	// Progress is how close Current is to the target, from 0 to 1; 1 once
	// achieved.
	Progress float64
	// Achieved is true once the goal was marked achieved or Current meets
	// the target.
	Achieved bool
}

// WithProgress attaches each goal's progress, reading the stats of every
// trick involved once.
func (s *GoalService) WithProgress(ctx context.Context, owner pgtype.UUID, goals []dbgen.Goal) ([]GoalView, error) {
	stats := map[pgtype.UUID][]dbgen.TrickStatsRow{}
	for _, g := range goals {
		if _, ok := stats[g.TrickID]; ok {
			continue
		}
		rows, err := s.q.TrickStats(ctx, dbgen.TrickStatsParams{TrickID: g.TrickID, UserID: owner})
		if err != nil {
			return nil, fmt.Errorf("goal: trick stats: %w", err)
		}
		stats[g.TrickID] = rows
	}
	views := make([]GoalView, len(goals))
	for i, g := range goals {
		views[i] = goalProgress(g, stats[g.TrickID])
	}
	return views, nil
}

// goalProgress evaluates a goal against its trick's per-metric stats.
func goalProgress(g dbgen.Goal, stats []dbgen.TrickStatsRow) GoalView {
	view := GoalView{Goal: g}
	for _, st := range stats {
		if st.Metric != g.Metric {
			continue
		}
		switch g.Stat {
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
	case g.Comparator == dbgen.ComparatorGte:
		view.Achieved = *view.Current >= target
	case g.Comparator == dbgen.ComparatorLte:
		view.Achieved = *view.Current <= target
	}

	switch {
	case view.Achieved:
		view.Progress = 1
	case view.Current == nil:
		view.Progress = 0
	case g.Comparator == dbgen.ComparatorGte && target > 0:
		view.Progress = clamp01(*view.Current / target)
	case g.Comparator == dbgen.ComparatorLte && *view.Current > 0:
		// Lower is better: halfway there at twice the target.
		view.Progress = clamp01(target / *view.Current)
	}
	return view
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
