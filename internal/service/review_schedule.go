package service

import (
	"math"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

// The spaced-repetition schedule (#84). SM-2 in spirit:
// an ease factor per trick, multiplied into the interval on every pass
// and knocked down on a miss. Kept here as plain values with no database
// and no clock of its own, so the arithmetic is testable on its own and
// the service layer stays about storage.
const (
	// Where a trick's ease starts, and how far it can fall. Both are
	// SM-2's numbers: below about 1.3 the intervals stop growing in any
	// useful way and the trick just churns.
	defaultEase = 2.5
	minEase     = 1.3
	maxEase     = 3.0

	// Juggling is not vocabulary: a pattern left alone for half a year
	// is gone whatever the algorithm believes, so intervals stop there.
	maxIntervalDays = 180
)

// ReviewSchedule is what spaced repetition knows about one trick: how
// long the current gap is, how easy the trick has been, how often it has
// been lost, and when it is next due.
type ReviewSchedule struct {
	IntervalDays int32
	Ease         float64
	Lapses       int32
	DueAt        time.Time
}

// firstIntervalDays is where a trick starts, by how the first grading
// went. A fail or a scrape leaves it due again tomorrow.
func firstIntervalDays(grade dbgen.ReviewGrade) int32 {
	switch grade {
	case dbgen.ReviewGradeFail, dbgen.ReviewGradeHard:
		return 1
	case dbgen.ReviewGradeEasy:
		return 4
	default:
		return 2
	}
}

// NextSchedule applies a grade to a trick's schedule and says when it
// comes back. current is nil for a trick graded for the first time (or
// one that only ever carried a snooze, which sets a due date but no
// interval).
func NextSchedule(current *ReviewSchedule, grade dbgen.ReviewGrade, now time.Time) ReviewSchedule {
	next := ReviewSchedule{Ease: defaultEase}
	if current != nil && current.IntervalDays > 0 {
		next = *current
	}

	switch grade {
	case dbgen.ReviewGradeFail:
		// A miss sends the trick back to tomorrow and makes it harder
		// for good: that is what distinguishes a trick that keeps
		// slipping from one that is merely new.
		next.Ease -= 0.2
		next.Lapses++
		next.IntervalDays = 1
	case dbgen.ReviewGradeHard:
		next.Ease -= 0.15
		next.IntervalDays = growInterval(current, grade, next.Ease)
	case dbgen.ReviewGradeEasy:
		next.Ease += 0.15
		next.IntervalDays = growInterval(current, grade, next.Ease)
	default: // good
		next.IntervalDays = growInterval(current, grade, next.Ease)
	}

	next.Ease = math.Min(maxEase, math.Max(minEase, next.Ease))
	if next.IntervalDays > maxIntervalDays {
		next.IntervalDays = maxIntervalDays
	}
	if next.IntervalDays < 1 {
		next.IntervalDays = 1
	}
	next.DueAt = now.AddDate(0, 0, int(next.IntervalDays))
	return next
}

// growInterval stretches the current gap for a pass. A trick with no
// interval yet starts from the first-interval table instead.
func growInterval(current *ReviewSchedule, grade dbgen.ReviewGrade, ease float64) int32 {
	if current == nil || current.IntervalDays < 1 {
		return firstIntervalDays(grade)
	}
	factor := ease
	switch grade {
	case dbgen.ReviewGradeHard:
		// A pass that was a struggle still moves forward, but barely.
		factor = 1.2
	case dbgen.ReviewGradeEasy:
		factor = ease * 1.3
	default:
		// Good grows by the ease itself; a fail never reaches here.
	}
	grown := int32(math.Round(float64(current.IntervalDays) * factor))
	if grown <= current.IntervalDays {
		grown = current.IntervalDays + 1
	}
	return grown
}

// GradeFor reads a grade off what was achieved against the bar: a miss
// is a fail, a scrape is hard, comfortably over is easy. This is the
// half of grading that juggling can do and flashcards cannot -- the log
// carries a number, so the user does not have to rate anything by hand.
// Always measured against the trick's own criterion, never a plan
// entry's override, so an easy warmup bar cannot inflate the schedule.
//
// A volume bar (total, count) grades pass or fail and nothing between.
// Doing twice the reps asked for says the user put in twice the work,
// not that the trick has got easy, so reading an interval out of the
// margin would stretch the schedule for exactly the tricks being drilled
// hardest.
func GradeFor(achieved, target float64, stat dbgen.CriterionStat, comparator dbgen.Comparator) dbgen.ReviewGrade {
	met := MeetsCriterion(achieved, target, comparator)
	if IsVolume(stat) {
		if met {
			return dbgen.ReviewGradeGood
		}
		return dbgen.ReviewGradeFail
	}
	if target == 0 {
		return dbgen.ReviewGradeGood
	}
	// For a "stay under" bar, being further under is the better result,
	// so the ratio is the other way up.
	ratio := achieved / target
	if comparator == dbgen.ComparatorLte {
		if achieved <= 0 {
			return dbgen.ReviewGradeEasy
		}
		ratio = target / achieved
	}
	switch {
	case ratio < 1:
		return dbgen.ReviewGradeFail
	case ratio < 1.1:
		return dbgen.ReviewGradeHard
	case ratio < 1.5:
		return dbgen.ReviewGradeGood
	default:
		return dbgen.ReviewGradeEasy
	}
}
