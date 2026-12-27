package service

import (
	"context"
	"errors"
	"fmt"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// BadgeProgress is the current value and threshold for one achievement.
type BadgeProgress struct {
	ID     string  `json:"id"`
	Value  float64 `json:"value"`
	Target float64 `json:"target"`
	Closed bool    `json:"closed,omitempty"`
}

var earlyAdopterCutoff = time.Date(2027, time.February, 1, 0, 0, 0, 0, time.UTC)

// The Siteswap Game's levels are the web app's
// (apps/web/src/lib/siteswapGame/levels.ts); levels.test.ts there holds
// these to them.
const (
	gameLevels         = 15
	gameNineBallsLevel = 13
)

// collectorBadge is for the badges themselves, so it doesn't count itself.
const collectorBadge = "badges-50"

func (s *ProfileService) awardBadges(ctx context.Context, id pgtype.UUID) error {
	profile, err := s.q.GetUserProfile(ctx, id)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	if err == nil && !profile.ShowBadges {
		return nil
	}
	user, err := s.q.GetUserByID(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil || user.IsGuest || user.IsSystem {
		return err
	}
	highlights, err := profileHighlights(ctx, s.q, id)
	if err != nil {
		return err
	}
	catalog, err := s.BadgeCatalog(ctx, id, highlights, user.CreatedAt.Time)
	if err != nil {
		return err
	}
	var badges []string
	for _, badge := range catalog {
		if badge.reached() {
			badges = append(badges, badge.ID)
		}
	}
	if len(badges) == 0 {
		return nil
	}
	return s.q.EarnBadges(ctx, dbgen.EarnBadgesParams{UserID: id, Badges: badges})
}

func (b BadgeProgress) reached() bool { return b.Value >= b.Target }

// BadgeCatalog evaluates progress with the same thresholds the worker awards.
func (s *ProfileService) BadgeCatalog(ctx context.Context, id pgtype.UUID, highlights dbgen.AllTimeHighlightsRow, registeredAt time.Time) ([]BadgeProgress, error) {
	stats, err := s.q.BadgeStats(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("badges: stats: %w", err)
	}
	goals, err := s.achievedGoals(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("badges: goals: %w", err)
	}
	catalog, err := badgeProgress(highlights, stats, goals, registeredAt)
	if err != nil {
		return nil, err
	}

	// A badge stays earned when what earned it is gone.
	held := map[string]bool{}
	earned, err := s.q.UserBadges(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("badges: earned: %w", err)
	}
	for _, badge := range earned {
		held[badge.Badge] = true
	}
	for _, badge := range catalog {
		if badge.reached() {
			held[badge.ID] = true
		}
	}
	delete(held, collectorBadge)
	return append(catalog, BadgeProgress{ID: collectorBadge, Value: float64(len(held)), Target: 50}), nil
}

type achievedGoals struct{ goals, milestones, records int }

// achievedGoals counts goals as the app shows them: ticked off, or met by
// their logs.
func (s *ProfileService) achievedGoals(ctx context.Context, id pgtype.UUID) (achievedGoals, error) {
	var count achievedGoals
	service := NewGoalService(s.q)
	goals, err := service.ListByUser(ctx, id)
	if err != nil {
		return count, err
	}
	views, err := service.WithProgress(ctx, id, goals)
	if err != nil {
		return count, err
	}
	records, err := s.q.RecordGoals(ctx, id)
	if err != nil {
		return count, err
	}
	record := make(map[pgtype.UUID]bool, len(records))
	for _, goal := range records {
		record[goal] = true
	}
	for _, goal := range views {
		if !goal.Achieved {
			continue
		}
		count.goals++
		if goal.Milestone {
			count.milestones++
		}
		if record[goal.ID] {
			count.records++
		}
	}
	return count, nil
}

func badgeProgress(highlights dbgen.AllTimeHighlightsRow, stats dbgen.BadgeStatsRow, goals achievedGoals, registeredAt time.Time) ([]BadgeProgress, error) {
	longest, err := highlights.LongestRun.Float64Value()
	if err != nil {
		return nil, err
	}
	catalog := []BadgeProgress{}
	reach := func(id string, value, target float64) {
		catalog = append(catalog, BadgeProgress{ID: id, Value: value, Target: target})
	}
	done := func(id string, ok bool) {
		value := 0.0
		if ok {
			value = 1
		}
		reach(id, value, 1)
	}

	registeredEarly := registeredAt.Before(earlyAdopterCutoff)
	done("early-adopter", registeredEarly)
	catalog[0].Closed = !registeredEarly

	reach("first-catches", highlights.Catches, 1)
	reach("hundred-catches", highlights.Catches, 100)
	reach("thousand-catches", highlights.Catches, 1000)
	reach("catches-10k", highlights.Catches, 10_000)
	reach("catches-100k", highlights.Catches, 100_000)
	reach("catches-1m", highlights.Catches, 1_000_000)

	reach("minute-run", longest.Float64, 60)
	for _, minutes := range []int{5, 15, 30, 60} {
		reach(fmt.Sprintf("run-%d", minutes), longest.Float64, float64(minutes*60))
	}
	reach("hour-juggled", highlights.Seconds, 3600)
	reach("five-sessions", float64(highlights.Sessions), 5)
	reach("ten-days", float64(highlights.Days), 10)

	reach("five-props", float64(stats.Qualified), 5)
	for props := 6; props <= 12; props++ {
		reach(fmt.Sprintf("qualify-%d", props), float64(stats.Qualified), float64(props))
	}
	for props := 5; props <= 14; props++ {
		reach(fmt.Sprintf("flash-%d", props), float64(stats.Flashed), float64(props))
	}

	reach("long-pattern", float64(highlights.Period), 7)
	done("siteswap-multiplex", stats.Multiplex)
	done("siteswap-sync", stats.Sync)
	done("siteswap-passing", stats.Passing)

	done("prop-ball", stats.Balls)
	done("prop-club", stats.Clubs)
	done("prop-ring", stats.Rings)
	reach("prop-poly", float64(stats.PropKinds), 3)

	reach("first-trick", float64(highlights.TricksCreated), 1)
	reach("library-10", float64(stats.Library), 10)
	reach("library-100", float64(stats.Library), 100)
	reach("first-list", float64(highlights.ListsCreated), 1)
	done("list-share", stats.SharedList)
	done("list-public", stats.PublicList)

	done("log-plan", stats.Planned)
	done("log-routine", stats.Routine)
	reach("first-goal", float64(highlights.GoalsCreated), 1)
	for _, target := range []int{1, 10, 100} {
		reach(fmt.Sprintf("goals-%d", target), float64(goals.goals), float64(target))
	}
	for _, target := range []int{1, 5} {
		reach(fmt.Sprintf("milestone-%d", target), float64(goals.milestones), float64(target))
	}
	done("goal-record", goals.records > 0)

	reach("first-map-pin", float64(highlights.HasMapPin), 1)
	reach("map-pins-10", float64(stats.MapPins), 10)

	done("app-public", stats.PublicProfile)
	done("app-picture", stats.Picture)
	done("app-link", stats.Link)
	done("app-feedback", stats.Feedback)

	done("game-hardcore", stats.HardcoreBest > 0)
	// A run that cleared four levels reached the fifth.
	reached := 0
	if stats.HardcoreBest > 0 {
		reached = min(int(stats.HardcoreBest)+1, gameLevels)
	}
	for _, level := range []int{5, 10, 15} {
		reach(fmt.Sprintf("game-hardcore-%d", level), float64(reached), float64(level))
	}
	reach("game-numbers", float64(stats.ClearedLevel), gameNineBallsLevel)
	reach("game-pro", float64(stats.ClearedLevel), gameLevels)
	return catalog, nil
}
