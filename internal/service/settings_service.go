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

// Settings are a user's preferences, with defaults for any never set.
type Settings struct {
	PracticeReminders bool
	// ColorScheme is light, dark, or auto (follow the system).
	ColorScheme dbgen.ColorScheme
	// SnoozeDays is how long snoozing a practice suggestion hides it.
	SnoozeDays int32
	// NewsEmails is whether the user wants emails about news (new
	// features); off unless they opt in.
	NewsEmails bool
	// TourCompleted is whether the user finished or dismissed the guided
	// tour; a new account takes it once.
	TourCompleted bool
}

// DefaultSettings are the settings of a user who never changed any.
func DefaultSettings() Settings {
	return Settings{ColorScheme: dbgen.ColorSchemeAuto, SnoozeDays: 30}
}

// SettingsPatch changes some settings; nil leaves one as it is.
type SettingsPatch struct {
	PracticeReminders *bool
	ColorScheme       *dbgen.ColorScheme
	SnoozeDays        *int32
	NewsEmails        *bool
	TourCompleted     *bool
}

// SettingsService reads and writes the current user's settings.
type SettingsService struct {
	q *dbgen.Queries
}

// NewSettingsService constructs a SettingsService.
func NewSettingsService(q *dbgen.Queries) *SettingsService {
	return &SettingsService{q: q}
}

func settingsFromRow(row dbgen.UserSetting) Settings {
	return Settings{
		PracticeReminders: row.PracticeReminders, ColorScheme: row.ColorScheme, SnoozeDays: row.SnoozeDays, NewsEmails: row.NewsEmails,
		TourCompleted: row.TourCompleted,
	}
}

// Get returns user's settings, the defaults if they never changed any.
func (s *SettingsService) Get(ctx context.Context, user pgtype.UUID) (Settings, error) {
	row, err := s.q.GetUserSettings(ctx, user)
	if errors.Is(err, pgx.ErrNoRows) {
		return DefaultSettings(), nil
	}
	if err != nil {
		return Settings{}, fmt.Errorf("settings: get: %w", err)
	}
	return settingsFromRow(row), nil
}

// Update applies a patch to user's settings and returns them all.
func (s *SettingsService) Update(ctx context.Context, user pgtype.UUID, p SettingsPatch) (Settings, error) {
	current, err := s.Get(ctx, user)
	if err != nil {
		return Settings{}, err
	}
	if p.PracticeReminders != nil {
		current.PracticeReminders = *p.PracticeReminders
	}
	if p.ColorScheme != nil {
		current.ColorScheme = *p.ColorScheme
	}
	if p.SnoozeDays != nil {
		current.SnoozeDays = *p.SnoozeDays
	}
	if p.NewsEmails != nil {
		current.NewsEmails = *p.NewsEmails
	}
	if p.TourCompleted != nil {
		current.TourCompleted = *p.TourCompleted
	}
	row, err := s.q.UpsertUserSettings(ctx, dbgen.UpsertUserSettingsParams{
		UserID:            user,
		PracticeReminders: current.PracticeReminders,
		ColorScheme:       current.ColorScheme,
		SnoozeDays:        current.SnoozeDays,
		NewsEmails:        current.NewsEmails,
		TourCompleted:     current.TourCompleted,
		UpdatedAt:         requiredTimestamptz(time.Now()),
	})
	if err != nil {
		return Settings{}, fmt.Errorf("settings: update: %w", err)
	}
	return settingsFromRow(row), nil
}
