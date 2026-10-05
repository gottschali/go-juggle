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
}

// SettingsPatch changes some settings; nil leaves one as it is.
type SettingsPatch struct {
	PracticeReminders *bool
}

// SettingsService reads and writes the current user's settings.
type SettingsService struct {
	q *dbgen.Queries
}

// NewSettingsService constructs a SettingsService.
func NewSettingsService(q *dbgen.Queries) *SettingsService {
	return &SettingsService{q: q}
}

// Get returns user's settings, the defaults if they never changed any.
func (s *SettingsService) Get(ctx context.Context, user pgtype.UUID) (Settings, error) {
	row, err := s.q.GetUserSettings(ctx, user)
	if errors.Is(err, pgx.ErrNoRows) {
		return Settings{}, nil
	}
	if err != nil {
		return Settings{}, fmt.Errorf("settings: get: %w", err)
	}
	return Settings{PracticeReminders: row.PracticeReminders}, nil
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
	row, err := s.q.UpsertUserSettings(ctx, dbgen.UpsertUserSettingsParams{
		UserID:            user,
		PracticeReminders: current.PracticeReminders,
		UpdatedAt:         requiredTimestamptz(time.Now()),
	})
	if err != nil {
		return Settings{}, fmt.Errorf("settings: update: %w", err)
	}
	return Settings{PracticeReminders: row.PracticeReminders}, nil
}
