package service

import (
	"context"
	"fmt"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

// dateLayout is how activity days travel: plain local dates, no time.
const dateLayout = "2006-01-02"

// DayActivity is one local day's practice.
type DayActivity struct {
	Date     string // YYYY-MM-DD in the user's time zone
	Logs     int64
	Sessions int64
	// Seconds practiced: the longer of the day's ended sessions and its
	// logged durations.
	Seconds float64
}

// Streak is a user's run of consecutive practice days.
type Streak struct {
	// Current counts the consecutive days with practice up to today, or up
	// to yesterday when today has none yet: the streak is still alive
	// until a whole day passes without practice.
	Current int
	Longest int
	// PracticedToday is whether today already counts.
	PracticedToday bool
}

// Activity returns owner's practice per local day in loc, from the date
// from through to (inclusive), leaving out days without any.
func (s *StatsService) Activity(ctx context.Context, owner pgtype.UUID, loc *time.Location, from, to time.Time) ([]DayActivity, error) {
	start := time.Date(from.Year(), from.Month(), from.Day(), 0, 0, 0, 0, loc)
	end := time.Date(to.Year(), to.Month(), to.Day(), 0, 0, 0, 0, loc).AddDate(0, 0, 1)
	rows, err := s.q.DailyActivity(ctx, dbgen.DailyActivityParams{
		Tz:       loc.String(),
		OwnerID:  owner,
		FromTime: requiredTimestamptz(start),
		ToTime:   requiredTimestamptz(end),
	})
	if err != nil {
		return nil, fmt.Errorf("stats: activity: %w", err)
	}
	days := make([]DayActivity, len(rows))
	for i, r := range rows {
		days[i] = DayActivity{Date: r.Day.Time.Format(dateLayout), Logs: r.Logs, Sessions: r.Sessions, Seconds: r.Seconds}
	}
	return days, nil
}

// Streak computes owner's current and longest practice streaks in loc,
// as of now.
func (s *StatsService) Streak(ctx context.Context, owner pgtype.UUID, loc *time.Location, now time.Time) (Streak, error) {
	rows, err := s.q.ActiveDays(ctx, dbgen.ActiveDaysParams{Tz: loc.String(), OwnerID: owner})
	if err != nil {
		return Streak{}, fmt.Errorf("stats: active days: %w", err)
	}
	days := make([]string, len(rows))
	for i, r := range rows {
		days[i] = r.Time.Format(dateLayout)
	}
	return streak(days, now.In(loc).Format(dateLayout)), nil
}

// streak counts streaks from distinct active days (YYYY-MM-DD, newest
// first) as of today.
func streak(days []string, today string) Streak {
	var st Streak
	parse := func(d string) time.Time {
		t, _ := time.Parse(dateLayout, d)
		return t
	}
	todayT := parse(today)
	run := 0
	var prev time.Time
	for i, d := range days {
		t := parse(d)
		if t.After(todayT) {
			// A clock ahead of ours logged "tomorrow"; it can't extend a
			// streak that ends today.
			continue
		}
		if i > 0 && run > 0 && prev.Sub(t) == 24*time.Hour {
			run++
		} else {
			run = 1
		}
		prev = t
		st.Longest = max(st.Longest, run)
	}

	// The current streak is the run that ends today or yesterday.
	expect := todayT
	for _, d := range days {
		t := parse(d)
		if t.After(todayT) {
			continue
		}
		if t.Equal(todayT) {
			st.PracticedToday = true
		}
		if st.Current == 0 && !st.PracticedToday && t.Equal(todayT.AddDate(0, 0, -1)) {
			expect = t
		}
		if !t.Equal(expect) {
			break
		}
		st.Current++
		expect = expect.AddDate(0, 0, -1)
	}
	return st
}
