package service

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"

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
		assert.Equal(t, tc.days, got.IntervalDays, "first %s interval = %d days, want %d", tc.grade, got.IntervalDays, tc.days)
		want := now.AddDate(0, 0, int(tc.days))
		assert.True(t, got.DueAt.Equal(want), "first %s due %v, want %v", tc.grade, got.DueAt, want)
	}
}

func TestNextScheduleGrows(t *testing.T) {
	now := time.Date(2026, 3, 1, 10, 0, 0, 0, time.UTC)
	current := &ReviewSchedule{IntervalDays: 10, Ease: defaultEase}

	good := NextSchedule(current, dbgen.ReviewGradeGood, now)
	if good.IntervalDays != 25 { // 10 * 2.5
		t.Errorf("good interval = %d, want 25", good.IntervalDays)
	}
	assert.InDelta(t, defaultEase, good.Ease, 1e-9)

	hard := NextSchedule(current, dbgen.ReviewGradeHard, now)
	if hard.IntervalDays != 12 { // 10 * 1.2, not the ease
		t.Errorf("hard interval = %d, want 12", hard.IntervalDays)
	}
	assert.Less(t, hard.Ease, defaultEase)

	easy := NextSchedule(current, dbgen.ReviewGradeEasy, now)
	assert.Greater(t, easy.IntervalDays, good.IntervalDays)
}

func TestNextScheduleFailResets(t *testing.T) {
	now := time.Date(2026, 3, 1, 10, 0, 0, 0, time.UTC)
	current := &ReviewSchedule{IntervalDays: 60, Ease: defaultEase, Lapses: 1}
	got := NextSchedule(current, dbgen.ReviewGradeFail, now)
	assert.EqualValues(t, 1, got.IntervalDays)
	assert.EqualValues(t, 2, got.Lapses)
	assert.Less(t, got.Ease, defaultEase)
}

func TestNextScheduleEaseFloorAndCeiling(t *testing.T) {
	now := time.Now()
	s := &ReviewSchedule{IntervalDays: 3, Ease: minEase}
	for range 10 {
		next := NextSchedule(s, dbgen.ReviewGradeFail, now)
		s = &next
	}
	assert.GreaterOrEqual(t, s.Ease, minEase)
	s = &ReviewSchedule{IntervalDays: 3, Ease: defaultEase}
	for range 10 {
		next := NextSchedule(s, dbgen.ReviewGradeEasy, now)
		s = &next
	}
	assert.LessOrEqual(t, s.Ease, maxEase)
}

func TestNextScheduleCapsTheInterval(t *testing.T) {
	now := time.Now()
	s := &ReviewSchedule{IntervalDays: maxIntervalDays, Ease: defaultEase}
	got := NextSchedule(s, dbgen.ReviewGradeEasy, now)
	assert.EqualValues(t, maxIntervalDays, got.IntervalDays)
}

// A pass must always move the trick further out, even when rounding
// would otherwise leave the interval where it was.
func TestNextScheduleAlwaysAdvancesOnAPass(t *testing.T) {
	now := time.Now()
	s := &ReviewSchedule{IntervalDays: 1, Ease: minEase}
	got := NextSchedule(s, dbgen.ReviewGradeHard, now)
	assert.Greater(t, got.IntervalDays, s.IntervalDays)
}

// A snooze writes a due date and no interval; grading such a trick has
// to start from scratch rather than treat the gap as an interval.
func TestNextScheduleIgnoresASnoozeOnlyRow(t *testing.T) {
	now := time.Now()
	snoozed := &ReviewSchedule{IntervalDays: 0, Ease: 0, DueAt: now.AddDate(0, 0, 30)}
	got := NextSchedule(snoozed, dbgen.ReviewGradeGood, now)
	assert.EqualValues(t, 2, got.IntervalDays, "grading a snoozed trick = %d days at ease %v, want 2 days at %v", got.IntervalDays, got.Ease, defaultEase)
	assert.InDelta(t, defaultEase, got.Ease, 1e-9, "grading a snoozed trick = %d days at ease %v, want 2 days at %v", got.IntervalDays, got.Ease, defaultEase)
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
		got := GradeFor(tc.achieved, tc.target, tc.stat, tc.comparator)
		assert.Equal(t, tc.want, got, "%s: GradeFor(%v, %v, %s) = %s, want %s", tc.name, tc.achieved, tc.target, tc.stat, got, tc.want)
	}
}
