package service

import (
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

func TestNextScheduleFirstGrade(t *testing.T) {
	now := time.Date(2026, 3, 1, 10, 0, 0, 0, time.UTC)
	for _, tc := range []struct {
		grade dbgen.ReviewGrade
		days  int32
	}{
		{dbgen.ReviewGradeFail, 1},
		{dbgen.ReviewGradeHard, 1},
		{dbgen.ReviewGradeGood, 2},
		{dbgen.ReviewGradeEasy, 4},
	} {
		got := NextSchedule(nil, tc.grade, now)
		if got.IntervalDays != tc.days {
			t.Errorf("first %s interval = %d days, want %d", tc.grade, got.IntervalDays, tc.days)
		}
		if want := now.AddDate(0, 0, int(tc.days)); !got.DueAt.Equal(want) {
			t.Errorf("first %s due %v, want %v", tc.grade, got.DueAt, want)
		}
	}
}

func TestNextScheduleGrows(t *testing.T) {
	now := time.Date(2026, 3, 1, 10, 0, 0, 0, time.UTC)
	current := &ReviewSchedule{IntervalDays: 10, Ease: defaultEase}

	good := NextSchedule(current, dbgen.ReviewGradeGood, now)
	if good.IntervalDays != 25 { // 10 * 2.5
		t.Errorf("good interval = %d, want 25", good.IntervalDays)
	}
	if good.Ease != defaultEase {
		t.Errorf("good ease = %v, want it unchanged at %v", good.Ease, defaultEase)
	}

	hard := NextSchedule(current, dbgen.ReviewGradeHard, now)
	if hard.IntervalDays != 12 { // 10 * 1.2, not the ease
		t.Errorf("hard interval = %d, want 12", hard.IntervalDays)
	}
	if hard.Ease >= defaultEase {
		t.Errorf("hard ease = %v, want it below %v", hard.Ease, defaultEase)
	}

	easy := NextSchedule(current, dbgen.ReviewGradeEasy, now)
	if easy.IntervalDays <= good.IntervalDays {
		t.Errorf("easy interval = %d, want more than good's %d", easy.IntervalDays, good.IntervalDays)
	}
}

func TestNextScheduleFailResets(t *testing.T) {
	now := time.Date(2026, 3, 1, 10, 0, 0, 0, time.UTC)
	current := &ReviewSchedule{IntervalDays: 60, Ease: defaultEase, Lapses: 1}
	got := NextSchedule(current, dbgen.ReviewGradeFail, now)
	if got.IntervalDays != 1 {
		t.Errorf("fail interval = %d, want 1", got.IntervalDays)
	}
	if got.Lapses != 2 {
		t.Errorf("fail lapses = %d, want 2", got.Lapses)
	}
	if got.Ease >= defaultEase {
		t.Errorf("fail ease = %v, want it below %v", got.Ease, defaultEase)
	}
}

func TestNextScheduleEaseFloorAndCeiling(t *testing.T) {
	now := time.Now()
	s := &ReviewSchedule{IntervalDays: 3, Ease: minEase}
	for range 10 {
		next := NextSchedule(s, dbgen.ReviewGradeFail, now)
		s = &next
	}
	if s.Ease < minEase {
		t.Errorf("ease after ten fails = %v, want no lower than %v", s.Ease, minEase)
	}
	s = &ReviewSchedule{IntervalDays: 3, Ease: defaultEase}
	for range 10 {
		next := NextSchedule(s, dbgen.ReviewGradeEasy, now)
		s = &next
	}
	if s.Ease > maxEase {
		t.Errorf("ease after ten easies = %v, want no higher than %v", s.Ease, maxEase)
	}
}

func TestNextScheduleCapsTheInterval(t *testing.T) {
	now := time.Now()
	s := &ReviewSchedule{IntervalDays: maxIntervalDays, Ease: defaultEase}
	got := NextSchedule(s, dbgen.ReviewGradeEasy, now)
	if got.IntervalDays != maxIntervalDays {
		t.Errorf("interval = %d, want it capped at %d", got.IntervalDays, maxIntervalDays)
	}
}

// A pass must always move the trick further out, even when rounding
// would otherwise leave the interval where it was.
func TestNextScheduleAlwaysAdvancesOnAPass(t *testing.T) {
	now := time.Now()
	s := &ReviewSchedule{IntervalDays: 1, Ease: minEase}
	got := NextSchedule(s, dbgen.ReviewGradeHard, now)
	if got.IntervalDays <= s.IntervalDays {
		t.Errorf("hard on a 1-day interval = %d, want more than 1", got.IntervalDays)
	}
}

// A snooze writes a due date and no interval; grading such a trick has
// to start from scratch rather than treat the gap as an interval.
func TestNextScheduleIgnoresASnoozeOnlyRow(t *testing.T) {
	now := time.Now()
	snoozed := &ReviewSchedule{IntervalDays: 0, Ease: 0, DueAt: now.AddDate(0, 0, 30)}
	got := NextSchedule(snoozed, dbgen.ReviewGradeGood, now)
	if got.IntervalDays != 2 || got.Ease != defaultEase {
		t.Errorf("grading a snoozed trick = %d days at ease %v, want 2 days at %v", got.IntervalDays, got.Ease, defaultEase)
	}
}

func TestGradeFor(t *testing.T) {
	for _, tc := range []struct {
		name       string
		achieved   float64
		target     float64
		stat       dbgen.CriterionStat
		comparator dbgen.Comparator
		want       dbgen.ReviewGrade
	}{
		{"missed it", 42, 50, dbgen.CriterionStatBest, dbgen.ComparatorGte, dbgen.ReviewGradeFail},
		{"scraped it", 51, 50, dbgen.CriterionStatBest, dbgen.ComparatorGte, dbgen.ReviewGradeHard},
		{"met it", 60, 50, dbgen.CriterionStatBest, dbgen.ComparatorGte, dbgen.ReviewGradeGood},
		{"sailed past it", 90, 50, dbgen.CriterionStatBest, dbgen.ComparatorGte, dbgen.ReviewGradeEasy},
		{"exactly on the bar", 50, 50, dbgen.CriterionStatBest, dbgen.ComparatorGte, dbgen.ReviewGradeHard},
		{"under a stay-under bar", 20, 50, dbgen.CriterionStatBest, dbgen.ComparatorLte, dbgen.ReviewGradeEasy},
		{"over a stay-under bar", 80, 50, dbgen.CriterionStatBest, dbgen.ComparatorLte, dbgen.ReviewGradeFail},
		// Volume is effort, not ease: the margin says nothing about the
		// trick, so these two grades are all a volume bar can produce.
		{"all ten attempts", 10, 10, dbgen.CriterionStatCount, dbgen.ComparatorGte, dbgen.ReviewGradeGood},
		{"triple the attempts", 30, 10, dbgen.CriterionStatCount, dbgen.ComparatorGte, dbgen.ReviewGradeGood},
		{"four of ten attempts", 4, 10, dbgen.CriterionStatCount, dbgen.ComparatorGte, dbgen.ReviewGradeFail},
		{"a long warmup", 1800, 600, dbgen.CriterionStatTotal, dbgen.ComparatorGte, dbgen.ReviewGradeGood},
		{"a short warmup", 120, 600, dbgen.CriterionStatTotal, dbgen.ComparatorGte, dbgen.ReviewGradeFail},
		{"within the time budget", 300, 900, dbgen.CriterionStatTotal, dbgen.ComparatorLte, dbgen.ReviewGradeGood},
	} {
		if got := GradeFor(tc.achieved, tc.target, tc.stat, tc.comparator); got != tc.want {
			t.Errorf("%s: GradeFor(%v, %v, %s) = %s, want %s", tc.name, tc.achieved, tc.target, tc.stat, got, tc.want)
		}
	}
}
