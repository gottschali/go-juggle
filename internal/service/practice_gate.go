package service

import (
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

// A plan entry can override the trick's practice criterion for this session.
// Reaching a gte target completes the entry. An lte limit only flags excess:
// treating it as a target would complete the entry at zero.

// SessionStats is what one session logged for one trick, metric and
// side: the numbers a criterion_stat can read, as plain floats. It is
// SessionTrickStats' row with the pgtype unwrapped, so the arithmetic
// below is testable without a database.
type SessionStats struct {
	Best     float64
	Mean     float64
	Total    float64
	Attempts int64
}

// Value is the number a bar with this stat compares against its target.
func (s SessionStats) Value(stat dbgen.CriterionStat) float64 {
	switch stat {
	case dbgen.CriterionStatMean:
		return s.Mean
	case dbgen.CriterionStatTotal:
		return s.Total
	case dbgen.CriterionStatCount:
		return float64(s.Attempts)
	default:
		return s.Best
	}
}

// IsVolume reports whether a stat measures how much was practiced rather
// than how well. Volume is effort, not ease, so it grades pass/fail and
// never says a trick has become easy -- see GradeFor.
func IsVolume(stat dbgen.CriterionStat) bool {
	return stat == dbgen.CriterionStatTotal || stat == dbgen.CriterionStatCount
}

// GateProgress is where a session stands against one bar.
type GateProgress struct {
	// Achieved is the stat's value over the session, Target the bar.
	Achieved float64
	Target   float64
	// Limit is set for an "at most" bar, which is a budget rather than
	// something to reach.
	Limit bool
	// Met is whether the bar is currently satisfied: a target that has
	// been reached, or a limit that has not been crossed.
	Met bool
	// Breached is set only for a limit, once it is crossed. A breached
	// limit is not a failed session; it is the point the entry is over.
	Breached bool
	// Remaining is how much is left: to reach a target, or of a limit's
	// budget. Never negative -- a crossed limit has none left.
	Remaining float64
}

// Done reports whether the entry this bar belongs to can be ticked off
// without the user saying so. A target does that by being reached. A
// limit never does: respecting a budget is not finishing the work, and
// the entry stays on the plan until the session ends or the user sets it
// aside. The one thing a crossed limit does is stop the entry, which is
// Breached, not Done.
func (p GateProgress) Done() bool {
	return !p.Limit && p.Met
}

// EvaluateGate reads a session's achieved value against a bar.
func EvaluateGate(achieved, target float64, comparator dbgen.Comparator) GateProgress {
	p := GateProgress{Achieved: achieved, Target: target, Limit: comparator == dbgen.ComparatorLte}
	if p.Limit {
		p.Met = achieved <= target
		p.Breached = !p.Met
	} else {
		p.Met = achieved >= target
	}
	if remaining := target - achieved; remaining > 0 {
		p.Remaining = remaining
	}
	return p
}

// MeetsCriterion is EvaluateGate's verdict on its own, for the callers
// that only need the yes/no.
func MeetsCriterion(achieved, target float64, comparator dbgen.Comparator) bool {
	return EvaluateGate(achieved, target, comparator).Met
}

// RingsAt is when a bar's alarm should sound, in the stat's own unit,
// and whether there is one to sound at all. Only a total-duration bar
// can ring: it is the only one whose crossing the client can predict
// from the clock rather than from the next log. The moment is the same
// either way -- at the target -- but it means opposite things: a target
// says the warmup is over, a limit says stop.
//
// Timing one run rather than a session's worth of them is a separate stopwatch.
func RingsAt(metric dbgen.Metric, stat dbgen.CriterionStat, alarm bool, target float64) (float64, bool) {
	if !alarm || metric != dbgen.MetricDuration || stat != dbgen.CriterionStatTotal {
		return 0, false
	}
	return target, true
}
