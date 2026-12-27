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
	// Estimated is set when logs in the other metric were converted to
	// read Current: a duration meeting a catches goal, or the other way
	// round. The figure is then an estimate, not a count.
	Estimated bool
}

// statsKey is the stats a goal is measured against: its trick's, over
// one hand's logs when the goal names one, and over the logs that count
// as one prop when it names one.
type statsKey struct {
	trick pgtype.UUID
	side  dbgen.NullHandSide
	prop  dbgen.NullPropKind
}

// WithProgress attaches each goal's progress. The stats come from two
// queries over every trick involved, not one per goal, so a page of
// goals costs the same whether it holds five or five hundred.
func (s *GoalService) WithProgress(ctx context.Context, owner pgtype.UUID, goals []dbgen.Goal) ([]GoalView, error) {
	if len(goals) == 0 {
		return nil, nil
	}
	tricks := make([]pgtype.UUID, 0, len(goals))
	seen := map[pgtype.UUID]bool{}
	for _, g := range goals {
		if !seen[g.TrickID] {
			seen[g.TrickID] = true
			tricks = append(tricks, g.TrickID)
		}
	}
	stats, err := s.statsByKey(ctx, owner, tricks)
	if err != nil {
		return nil, err
	}
	// The rate that reads one metric in the other, per trick and in as
	// few queries as the stats above: a page of goals costs the same
	// whether it holds five or five hundred. Not per side -- both hands
	// throw the same pattern at the same tempo.
	rates, err := trickRates(ctx, s.q, owner, tricks)
	if err != nil {
		return nil, err
	}
	views := make([]GoalView, len(goals))
	for i, g := range goals {
		rate := rates[g.TrickID].CatchesPerMinute
		if !bothHands(g.Side) {
			views[i] = goalProgress(g, stats[statsKey{g.TrickID, g.Side, g.Prop}], rate)
			continue
		}
		left := goalProgress(g, stats[statsKey{g.TrickID, dbgen.NullHandSide{HandSide: dbgen.HandSideLeft, Valid: true}, g.Prop}], rate)
		right := goalProgress(g, stats[statsKey{g.TrickID, dbgen.NullHandSide{HandSide: dbgen.HandSideRight, Valid: true}, g.Prop}], rate)
		views[i] = GoalView{
			Goal: g, Current: bothHandsCurrent(left.Current, right.Current),
			Achieved: left.Achieved && right.Achieved, Progress: min(left.Progress, right.Progress),
			Estimated: left.Current != nil && right.Current != nil && (left.Estimated || right.Estimated),
		}
	}
	return views, nil
}

func bothHands(side dbgen.NullHandSide) bool {
	return side.Valid && side.HandSide == dbgen.HandSideBoth
}

func bothHandsCurrent(left, right *float64) *float64 {
	if left == nil || right == nil {
		return nil
	}
	if *left <= *right {
		return left
	}
	return right
}

// countLogProps gives the logs of one trick that don't say their prop the
// trick's, which they count as, so a goal with a prop can read them.
func countLogProps(trickProp dbgen.NullPropKind, logs []dbgen.PracticeLog) {
	for i := range logs {
		if !logs[i].Prop.Valid {
			logs[i].Prop = trickProp
		}
	}
}

// trickProps reads the props of tricks in one query.
func trickProps(ctx context.Context, q *dbgen.Queries, tricks []pgtype.UUID) (map[pgtype.UUID]dbgen.NullPropKind, error) {
	rows, err := q.TrickProps(ctx, tricks)
	if err != nil {
		return nil, fmt.Errorf("goal: trick props: %w", err)
	}
	props := make(map[pgtype.UUID]dbgen.NullPropKind, len(rows))
	for _, r := range rows {
		props[r.ID] = r.Prop
	}
	return props, nil
}

func goalReadsSide(goal, log dbgen.NullHandSide) bool {
	if bothHands(goal) {
		return log.Valid && (log.HandSide == dbgen.HandSideLeft || log.HandSide == dbgen.HandSideRight)
	}
	return !goal.Valid || goal == log
}

// statsByKey reads the per-metric stats of every trick: over all its
// logs, and per hand, per prop and per both, in one query.
func (s *GoalService) statsByKey(
	ctx context.Context, owner pgtype.UUID, tricks []pgtype.UUID,
) (map[statsKey][]dbgen.TrickStatsRow, error) {
	rows, err := s.q.TricksGoalStats(ctx, dbgen.TricksGoalStatsParams{TrickIds: tricks, UserID: owner})
	if err != nil {
		return nil, fmt.Errorf("goal: trick stats: %w", err)
	}
	stats := make(map[statsKey][]dbgen.TrickStatsRow, len(tricks))
	for _, r := range rows {
		k := statsKey{trick: r.TrickID, side: r.Side, prop: r.Prop}
		stats[k] = append(stats[k], dbgen.TrickStatsRow{
			Prop: r.Prop, Metric: r.Metric, TotalAttempts: r.TotalAttempts, TotalValue: r.TotalValue, Best: r.Best, Mean: r.Mean,
			AloneAttempts: r.AloneAttempts, AloneTotal: r.AloneTotal, AloneBest: r.AloneBest,
		})
	}
	return stats, nil
}

// statsFor is the stats of one metric, nil when the trick has no logs in
// it.
func statsFor(stats []dbgen.TrickStatsRow, metric dbgen.Metric) *dbgen.TrickStatsRow {
	for i := range stats {
		if stats[i].Metric == metric {
			return &stats[i]
		}
	}
	return nil
}

// otherValue is the aggregate a stat reads, for the metric a goal is not
// written in: an unset numeric when there are no logs in it. Only best
// and total are read across metrics -- a mean is rebuilt from the sums,
// since the two metrics' means cannot be averaged. Only the logs that
// measure the other metric alone: a run measured both ways is already in
// the goal's own.
func otherValue(stats *dbgen.TrickStatsRow, stat dbgen.GoalStat) pgtype.Numeric {
	if stats == nil {
		return pgtype.Numeric{}
	}
	if stat == dbgen.GoalStatBest {
		return stats.AloneBest
	}
	return stats.AloneTotal
}

// goalProgress evaluates a goal against its trick's per-metric stats. A
// custom goal has no stat to meet: it is done once ticked off, and not at
// all before.
//
// rate is the trick's catches per minute, which lets the logs of the
// other metric be read in the goal's own: a 2-minute run counts towards
// a catches goal, and a 300-catch run towards a duration goal.
// The converted value is an estimate, flagged as such; a rate of 0 (an
// unknown one) leaves the goal reading its own metric alone. The
// conversion is applied to the rollup rather than log by log, so
// MinConvertibleSeconds is checked against the total for a total, and
// against the best run for a best.
func goalProgress(g dbgen.Goal, stats []dbgen.TrickStatsRow, rate float64) GoalView {
	view := GoalView{Goal: g}
	if !g.Metric.Valid {
		if g.AchievedAt.Valid {
			view.Achieved, view.Progress = true, 1
		}
		return view
	}
	own := statsFor(stats, g.Metric.Metric)
	other := statsFor(stats, otherMetric(g.Metric.Metric))
	// read converts one of the other metric's aggregates into the goal's
	// metric; nil when there is nothing to read or no rate to read it
	// with.
	read := func(n pgtype.Numeric) *float64 {
		if other == nil {
			return nil
		}
		v := numericToFloat64(n)
		if v == nil {
			return nil
		}
		c, ok := ConvertMetric(other.Metric, g.Metric.Metric, *v, rate)
		if !ok {
			return nil
		}
		return &c
	}
	switch g.Stat.GoalStat {
	case dbgen.GoalStatBest:
		if own != nil {
			view.Current = numericToFloat64(own.Best)
		}
		// The best run of either metric, whichever is higher read in the
		// goal's own.
		if est := read(otherValue(other, dbgen.GoalStatBest)); est != nil {
			if view.Current == nil || *est > *view.Current {
				view.Current, view.Estimated = est, true
			}
		}
	case dbgen.GoalStatMean:
		if own != nil {
			view.Current = numericToFloat64(own.Mean)
		}
		// A mean over both metrics: the sums added up, over the attempts
		// behind them. The other metric's attempts only count once its
		// sum can be read at all.
		if est := read(otherValue(other, dbgen.GoalStatTotal)); est != nil {
			sum, attempts := *est, other.AloneAttempts
			if own != nil {
				if ownSum := numericToFloat64(own.TotalValue); ownSum != nil {
					sum, attempts = sum+*ownSum, attempts+own.TotalAttempts
				}
			}
			if attempts > 0 {
				mean := sum / float64(attempts)
				view.Current, view.Estimated = &mean, true
			}
		}
	case dbgen.GoalStatTotal:
		if own != nil {
			view.Current = numericToFloat64(own.TotalValue)
		}
		if est := read(otherValue(other, dbgen.GoalStatTotal)); est != nil {
			total := *est
			if view.Current != nil {
				total += *view.Current
			}
			view.Current, view.Estimated = &total, true
		}
		if view.Current == nil && own != nil {
			// Logs without values still count as attempts.
			attempts := float64(own.TotalAttempts)
			view.Current = &attempts
		}
	}
	target := 0.0
	if t := numericToFloat64(g.Target); t != nil {
		target = *t
	}

	switch {
	case g.AchievedAt.Valid:
		view.Achieved = true
	case view.Current != nil:
		view.Achieved = *view.Current >= target
	}

	switch {
	case view.Achieved:
		view.Progress = 1
	case view.Current == nil:
		view.Progress = 0
	case target > 0:
		view.Progress = clamp01(*view.Current / target)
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
	// The same rates the progress above was read with, so the day a goal
	// was met agrees with the figure shown for it.
	tricks := make([]pgtype.UUID, 0, len(views))
	seen := map[pgtype.UUID]bool{}
	for _, g := range views {
		if !seen[g.TrickID] {
			seen[g.TrickID] = true
			tricks = append(tricks, g.TrickID)
		}
	}
	rates, err := trickRates(ctx, s.q, owner, tricks)
	if err != nil {
		return nil, err
	}
	props, err := trickProps(ctx, s.q, tricks)
	if err != nil {
		return nil, err
	}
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
			countLogProps(props[g.TrickID], trickLogs)
			logs[g.TrickID] = trickLogs
		}
		if at, ok := achievedSince(g.Goal, trickLogs, rates[g.TrickID].CatchesPerMinute); ok {
			out = append(out, GoalAchievement{Goal: g, At: at})
		}
	}
	return out, nil
}

// achievedSince replays a stat goal's logs (oldest first, with the props
// they count as; on its side and prop, if it has them) and returns the time of the log from which on its stat has
// met the target: for best and total the first log to reach it, for a
// mean the last time it climbed back over. False when the logs don't meet
// it now.
//
// A log in the other metric is read through rate, as goalProgress reads
// the rollups -- here log by log, which is the stricter reading: a run
// too short to convert is left out rather than folded into a total.
func achievedSince(g dbgen.Goal, logs []dbgen.PracticeLog, rate float64) (time.Time, bool) {
	return replayGoal(g, logs, rate, nil)
}

// visit receives each log that contributed a reading and the resulting stat.
func replayGoal(g dbgen.Goal, logs []dbgen.PracticeLog, rate float64, visit func(dbgen.PracticeLog, *float64)) (time.Time, bool) {
	if !g.Metric.Valid {
		return time.Time{}, false
	}
	target := 0.0
	if t := numericToFloat64(g.Target); t != nil {
		target = *t
	}
	type reading struct {
		attempts           int64
		sum, best, current *float64
	}
	readings := map[dbgen.HandSide]reading{}
	var since time.Time
	met := false
	for _, l := range logs {
		// The logs carry the prop they count as (countLogProps).
		if !goalReadsSide(g.Side, l.Side) || (g.Prop.Valid && l.Prop != g.Prop) {
			continue
		}
		logSum, logBest := numericToFloat64(l.SumValue), numericToFloat64(l.MaxValue)
		switch {
		case l.Metric == g.Metric.Metric:
		case g.Metric.Metric == dbgen.MetricDuration && l.DurationSeconds.Valid:
			// A run timed as well as counted: its own time, no estimate
			// (as practice_reading reads it).
			logSum, logBest = numericToFloat64(l.DurationSeconds), nil
			if l.Grain == dbgen.GrainObservation {
				logBest = logSum
			}
		default:
			// Only the readable part of the other metric counts: without
			// a conversion the log says nothing about this goal.
			logSum, logBest = convertOptional(l.Metric, g.Metric.Metric, logSum, rate), convertOptional(l.Metric, g.Metric.Metric, logBest, rate)
			if logSum == nil && logBest == nil {
				continue
			}
		}
		if l.BestUnconfirmed {
			logBest = nil // as practice_reading reads it
		}
		key := dbgen.HandSide("")
		if bothHands(g.Side) {
			key = l.Side.HandSide
		}
		currentReading := readings[key]
		currentReading.attempts += int64(l.Attempts)
		currentReading.sum = addOptional(currentReading.sum, logSum)
		currentReading.best = pickOptional(currentReading.best, logBest, math.Max)
		var current *float64
		switch g.Stat.GoalStat {
		case dbgen.GoalStatBest:
			current = currentReading.best
		case dbgen.GoalStatMean:
			if currentReading.sum != nil {
				mean := *currentReading.sum / float64(currentReading.attempts)
				current = &mean
			}
		case dbgen.GoalStatTotal:
			current = currentReading.sum
			if current == nil {
				n := float64(currentReading.attempts)
				current = &n
			}
		}
		currentReading.current = current
		readings[key] = currentReading
		if bothHands(g.Side) {
			current = bothHandsCurrent(readings[dbgen.HandSideLeft].current, readings[dbgen.HandSideRight].current)
		}
		if visit != nil && (logSum != nil || logBest != nil || g.Stat.GoalStat == dbgen.GoalStatTotal) {
			visit(l, current)
		}
		now := current != nil && *current >= target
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

// GoalCompletion summarises a set of goals (a list's, say) two ways:
// Total counts only achieved goals (half the goals achieved is 0.5),
// Relative averages each goal's progress (one achieved, one halfway is
// 0.75).
type GoalCompletion struct {
	Goals    int
	Achieved int
	Total    float64
	Relative float64
}

// Completed reports whether every goal is achieved (and there is one).
func (c GoalCompletion) Completed() bool {
	return c.Goals > 0 && c.Achieved == c.Goals
}

func goalCompletion(goals []GoalView) GoalCompletion {
	c := GoalCompletion{Goals: len(goals)}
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
