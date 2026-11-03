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
	// PushReminders is whether to push a daily reminder to the user's
	// browsers (#224), at ReminderHour (0-23) in TimeZone.
	PushReminders bool
	ReminderHour  int16
	// TimeZone is the user's IANA time zone, as the browser reports it.
	TimeZone string
	// PushAnnouncements is whether to push the admins' announcements to
	// the user's browsers too.
	PushAnnouncements bool
}

// ErrInvalidSettings is returned for a reminder hour outside 0-23 or a
// time zone Postgres does not know.
var ErrInvalidSettings = errors.New("invalid settings")

// DefaultSettings are the settings of a user who never changed any.
func DefaultSettings() Settings {
	return Settings{
		ColorScheme: dbgen.ColorSchemeAuto, SnoozeDays: 30,
		ReminderHour: 18, TimeZone: "UTC", PushAnnouncements: true,
	}
}

// SettingsPatch changes some settings; nil leaves one as it is.
type SettingsPatch struct {
	PracticeReminders *bool
	ColorScheme       *dbgen.ColorScheme
	SnoozeDays        *int32
	NewsEmails        *bool
	TourCompleted     *bool
	PushReminders     *bool
	ReminderHour      *int16
	TimeZone          *string
	PushAnnouncements *bool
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
		TourCompleted: row.TourCompleted, PushReminders: row.PushReminders, ReminderHour: row.ReminderHour,
		TimeZone: row.TimeZone, PushAnnouncements: row.PushAnnouncements,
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
		if *p.NewsEmails {
			if err := requireAccount(ctx, s.q, user); err != nil {
				return Settings{}, err
			}
		}
		current.NewsEmails = *p.NewsEmails
	}
	if p.TourCompleted != nil {
		current.TourCompleted = *p.TourCompleted
	}
	if p.PushReminders != nil {
		current.PushReminders = *p.PushReminders
	}
	if p.ReminderHour != nil {
		if *p.ReminderHour < 0 || *p.ReminderHour > 23 {
			return Settings{}, fmt.Errorf("%w: the reminder hour is not 0 to 23", ErrInvalidSettings)
		}
		current.ReminderHour = *p.ReminderHour
	}
	if p.TimeZone != nil && *p.TimeZone != current.TimeZone {
		known, err := s.q.IsTimeZone(ctx, *p.TimeZone)
		if err != nil {
			return Settings{}, fmt.Errorf("settings: time zone: %w", err)
		}
		if !known {
			return Settings{}, fmt.Errorf("%w: unknown time zone %q", ErrInvalidSettings, *p.TimeZone)
		}
		current.TimeZone = *p.TimeZone
	}
	if p.PushAnnouncements != nil {
		current.PushAnnouncements = *p.PushAnnouncements
	}
	row, err := s.q.UpsertUserSettings(ctx, dbgen.UpsertUserSettingsParams{
		UserID:            user,
		PracticeReminders: current.PracticeReminders,
		ColorScheme:       current.ColorScheme,
		SnoozeDays:        current.SnoozeDays,
		NewsEmails:        current.NewsEmails,
		TourCompleted:     current.TourCompleted,
		PushReminders:     current.PushReminders,
		ReminderHour:      current.ReminderHour,
		TimeZone:          current.TimeZone,
		PushAnnouncements: current.PushAnnouncements,
		UpdatedAt:         requiredTimestamptz(time.Now()),
	})
	if err != nil {
		return Settings{}, fmt.Errorf("settings: update: %w", err)
	}
	return settingsFromRow(row), nil
}
