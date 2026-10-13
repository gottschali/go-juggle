package service

import (
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

// What a plan entry asks of a session, and whether the session has
// delivered it (#119, docs/adr/0002). A bar is the four columns every
// criterion carries -- metric, stat, comparator, target -- read against
// one session's logs for one trick. The entry's own override if it has
// one, the trick's practice_criterion otherwise.
//
// The comparator is what makes a bar one of two quite different things:
//
//   - gte is a target. The entry is open until the session reaches it,
//     and ticks itself off when it does: "50 catches of 5 ball", "10
//     minutes of 4 ball", "10 attempts at 7 ball".
//   - lte is a limit. Nothing can be achieved, so it never ticks itself
//     off: "at most 15 minutes of 7 ball" is a budget, satisfied for as
//     long as it is respected and breached once it is crossed.
//
// Without that split a limit would read as met from zero and the entry
// would vanish from the plan before the user had done anything.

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
// Timing one run rather than a session's worth of them is a stopwatch,
// which is #130 and not this.
func RingsAt(metric dbgen.Metric, stat dbgen.CriterionStat, alarm bool, target float64) (float64, bool) {
	if !alarm || metric != dbgen.MetricDuration || stat != dbgen.CriterionStatTotal {
		return 0, false
	}
	return target, true
}
