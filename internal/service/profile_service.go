package service

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// ProfileService reads and updates juggler profiles, highlights, maps, and badges.
type ProfileService struct {
	q *dbgen.Queries

	rarityMu    sync.Mutex
	rarityUntil time.Time
	population  int64
	holders     map[string]int64
}

// NewProfileService builds a profile service with a short-lived rarity cache.
func NewProfileService(q *dbgen.Queries) *ProfileService {
	return &ProfileService{q: q}
}

// Settings returns the owner settings, with private defaults for new profiles.
func (s *ProfileService) Settings(ctx context.Context, id pgtype.UUID) (dbgen.UserProfile, error) {
	profile, err := s.q.GetUserProfile(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return dbgen.UserProfile{UserID: id, Links: []string{}, Props: []string{}, ShowBadges: true}, nil
	}
	return profile, err
}

// Save stores the owner settings and profile fields together.
func (s *ProfileService) Save(ctx context.Context, profile dbgen.PutUserProfileParams) (dbgen.UserProfile, error) {
	saved, err := s.q.PutUserProfile(ctx, profile)
	if err != nil {
		return saved, dbError("save profile", err)
	}
	return saved, nil
}

// SetVisibility changes publication independently of the profile editor.
func (s *ProfileService) SetVisibility(ctx context.Context, user pgtype.UUID, public bool) (dbgen.UserProfile, error) {
	return s.q.SetProfileVisibility(ctx, dbgen.SetProfileVisibilityParams{UserID: user, Public: public})
}

// SignatureTrick resolves a trick as an anonymous visitor would see it.
func (s *ProfileService) SignatureTrick(ctx context.Context, id pgtype.UUID) (TrickView, error) {
	tricks := NewTrickService(s.q, nil)
	trick, err := tricks.GetReadable(ctx, pgtype.UUID{}, id)
	if err != nil {
		return TrickView{}, err
	}
	return tricks.View(ctx, trick)
}

// ProfileStats combines all-time highlights with attempts split by prop type.
type ProfileStats struct {
	Highlights dbgen.AllTimeHighlightsRow
	Props      []dbgen.PracticePropMixRow
}

// Stats calculates the all-time figures used by both profile views.
func (s *ProfileService) Stats(ctx context.Context, id pgtype.UUID) (ProfileStats, error) {
	highlights, err := profileHighlights(ctx, s.q, id)
	if err != nil {
		return ProfileStats{}, err
	}
	props, err := s.q.PracticePropMix(ctx, id)
	return ProfileStats{Highlights: highlights, Props: props}, err
}

func profileHighlights(ctx context.Context, q *dbgen.Queries, id pgtype.UUID) (dbgen.AllTimeHighlightsRow, error) {
	settings, err := NewSettingsService(q).Get(ctx, id)
	if err != nil {
		return dbgen.AllTimeHighlightsRow{}, err
	}
	return q.AllTimeHighlights(ctx, dbgen.AllTimeHighlightsParams{OwnerID: id, Tz: settings.TimeZone})
}

// Public looks up the profile only when its owner has published it.
func (s *ProfileService) Public(ctx context.Context, username string) (dbgen.GetPublicProfileRow, error) {
	row, err := s.q.GetPublicProfile(ctx, username)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrNotFound
	}
	return row, err
}

// SetCoordinates sets or clears a pin on a session owned by the caller.
func (s *ProfileService) SetCoordinates(ctx context.Context, owner, id pgtype.UUID, lat, lon *float64, automatic bool) (dbgen.PracticeSession, error) {
	params := dbgen.SetSessionCoordinatesParams{ID: id, UserID: owner, Automatic: automatic}
	if lat != nil && lon != nil {
		params.Latitude = pgtype.Float8{Float64: *lat, Valid: true}
		params.Longitude = pgtype.Float8{Float64: *lon, Valid: true}
	}
	row, err := s.q.SetSessionCoordinates(ctx, params)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrNotFound
	}
	return row, err
}

// Coordinates returns exact coordinates and session IDs for the owner.
func (s *ProfileService) Coordinates(ctx context.Context, id pgtype.UUID) ([]dbgen.UserSessionCoordinatesRow, error) {
	return s.q.UserSessionCoordinates(ctx, id)
}

// PublicCoordinates returns coarsened pins after the caller checks that the map is shared.
func (s *ProfileService) PublicCoordinates(ctx context.Context, id pgtype.UUID) ([]dbgen.PublicSessionCoordinatesRow, error) {
	return s.q.PublicSessionCoordinates(ctx, id)
}

// Badge is an earned achievement and its cached rarity counts.
type Badge struct {
	ID         string
	EarnedAt   time.Time
	Holders    int64
	Population int64
}

// BadgeProgress is the current value and threshold for one achievement.
type BadgeProgress struct {
	ID     string  `json:"id"`
	Value  float64 `json:"value"`
	Target float64 `json:"target"`
	Closed bool    `json:"closed,omitempty"`
}

var earlyAdopterCutoff = time.Date(2027, time.February, 1, 0, 0, 0, 0, time.UTC)

func awardProfileBadges(ctx context.Context, q *dbgen.Queries, id pgtype.UUID) error {
	profile, err := q.GetUserProfile(ctx, id)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	if err == nil && !profile.ShowBadges {
		return nil
	}
	user, err := q.GetUserByID(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil || user.IsGuest || user.IsSystem {
		return err
	}
	stats, err := profileHighlights(ctx, q, id)
	if err != nil {
		return err
	}
	progress, err := BadgeCatalog(stats, user.CreatedAt.Time)
	if err != nil {
		return err
	}
	badges := make([]string, 0, len(progress))
	for _, badge := range progress {
		if badge.Value >= badge.Target {
			badges = append(badges, badge.ID)
		}
	}
	if len(badges) == 0 {
		return nil
	}
	return q.EarnBadges(ctx, dbgen.EarnBadgesParams{UserID: id, Badges: badges})
}

// BadgeCatalog evaluates progress with the same thresholds the worker awards.
func BadgeCatalog(stats dbgen.AllTimeHighlightsRow, registeredAt time.Time) ([]BadgeProgress, error) {
	longest, err := stats.LongestRun.Float64Value()
	if err != nil {
		return nil, err
	}
	early := BadgeProgress{ID: "early-adopter", Target: 1, Closed: !registeredAt.Before(earlyAdopterCutoff)}
	if !early.Closed {
		early.Value = 1
	}
	return []BadgeProgress{
		{ID: "first-catches", Value: stats.Catches, Target: 1},
		{ID: "hundred-catches", Value: stats.Catches, Target: 100},
		{ID: "thousand-catches", Value: stats.Catches, Target: 1000},
		{ID: "minute-run", Value: longest.Float64, Target: 60},
		{ID: "hour-juggled", Value: stats.Seconds, Target: 3600},
		{ID: "five-sessions", Value: float64(stats.Sessions), Target: 5},
		{ID: "ten-days", Value: float64(stats.Days), Target: 10},
		{ID: "five-props", Value: float64(stats.Qualified), Target: 5},
		{ID: "long-pattern", Value: float64(stats.Period), Target: 7},
		early,
		{ID: "first-trick", Value: float64(stats.TricksCreated), Target: 1},
		{ID: "first-list", Value: float64(stats.ListsCreated), Target: 1},
		{ID: "first-goal", Value: float64(stats.GoalsCreated), Target: 1},
		{ID: "first-map-pin", Value: float64(stats.HasMapPin), Target: 1},
	}, nil
}

// PendingBadgeAnnouncements lists earned awards that still need a popup.
func (s *ProfileService) PendingBadgeAnnouncements(ctx context.Context, user pgtype.UUID) ([]string, error) {
	return s.q.PendingBadgeAnnouncements(ctx, user)
}

// ClaimBadgeAnnouncements returns awards one tab or device has claimed to show.
func (s *ProfileService) ClaimBadgeAnnouncements(ctx context.Context, user pgtype.UUID, badges []string) ([]string, error) {
	return s.q.ClaimBadgeAnnouncements(ctx, dbgen.ClaimBadgeAnnouncementsParams{UserID: user, Badges: badges})
}

// Badges returns the earned achievements and their current rarity.
func (s *ProfileService) Badges(ctx context.Context, id pgtype.UUID) ([]Badge, error) {
	earned, err := s.q.UserBadges(ctx, id)
	if err != nil {
		return nil, err
	}
	result := make([]Badge, 0, len(earned))
	if len(earned) == 0 {
		return result, nil
	}
	s.rarityMu.Lock()
	defer s.rarityMu.Unlock()
	if time.Now().After(s.rarityUntil) {
		counts, err := s.q.BadgeCounts(ctx)
		if err != nil {
			return nil, err
		}
		population, err := s.q.BadgePopulation(ctx)
		if err != nil {
			return nil, err
		}
		s.holders = make(map[string]int64, len(counts))
		for _, count := range counts {
			s.holders[count.Badge] = count.Holders
		}
		s.population = population
		s.rarityUntil = time.Now().Add(5 * time.Minute)
	}
	for _, badge := range earned {
		result = append(result, Badge{
			ID: badge.Badge, EarnedAt: badge.EarnedAt.Time,
			Holders: max(1, s.holders[badge.Badge]), Population: max(1, s.population),
		})
	}
	return result, nil
}

// BadgesPending reports whether badge awards are waiting for the worker.
func (s *ProfileService) BadgesPending(ctx context.Context, user pgtype.UUID) (bool, error) {
	return s.q.BadgeRecalculationPending(ctx, user)
}

// RecalculateBadges processes a batch of pending awards. A failed job
// stays queued, and a write during evaluation leaves its newer revision queued.
func (s *ProfileService) RecalculateBadges(ctx context.Context) error {
	jobs, err := s.q.PendingBadgeRecalculations(ctx)
	if err != nil {
		return err
	}
	var failures error
	for _, job := range jobs {
		err := awardProfileBadges(ctx, s.q, job.UserID)
		if err == nil {
			err = s.q.CompleteBadgeRecalculation(ctx, dbgen.CompleteBadgeRecalculationParams(job))
		}
		if err != nil {
			failures = errors.Join(failures, fmt.Errorf("recalculate badges for %s: %w", job.UserID.String(), err))
			if err := s.q.DeferBadgeRecalculation(ctx, dbgen.DeferBadgeRecalculationParams(job)); err != nil {
				failures = errors.Join(failures, err)
			}
		}
	}
	return failures
}
