package service

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/stretchr/testify/assert"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
)

func TestSettingsService_DefaultsAndUpdate(t *testing.T) {
	q := newTestQueries(t)
	settings := NewSettingsService(q)
	ctx := context.Background()
	user := createTestUser(t, q)

	got, err := settings.Get(ctx, user.ID)
	require.NoError(t, err)
	require.Equal(t, DefaultSettings(), got, "Get before any change = %+v, %v; want the defaults", got, err)
	on := true
	got = must.OK(settings.Update(ctx, user.ID, SettingsPatch{PracticeReminders: &on}))(t)
	require.True(t, got.PracticeReminders, "Update = %+v, %v; want reminders on", got, err)
	// An empty patch keeps what's there.
	got = must.OK(settings.Update(ctx, user.ID, SettingsPatch{}))(t)
	require.True(t, got.PracticeReminders, "empty Update = %+v, %v; want reminders still on", got, err)
	got = must.OK(settings.Get(ctx, user.ID))(t)
	require.True(t, got.PracticeReminders, "Get after Update = %+v, %v; want reminders on", got, err)
	dark := dbgen.ColorSchemeDark
	got = must.OK(settings.Update(ctx, user.ID, SettingsPatch{ColorScheme: &dark}))(t)
	require.Equal(t, dark, got.ColorScheme, "Update of the color scheme = %+v, %v; want dark, reminders still on", got, err)
	require.True(t, got.PracticeReminders, "Update of the color scheme = %+v, %v; want dark, reminders still on", got, err)
	// News emails are opt-in: off by default, on only when asked for.
	assert.False(t, got.NewsEmails, "news emails should be off until opted into")
	got = must.OK(settings.Update(ctx, user.ID, SettingsPatch{NewsEmails: &on}))(t)
	require.True(t, got.NewsEmails, "Update of news emails = %+v, %v; want them on, the rest kept", got, err)
	require.Equal(t, dark, got.ColorScheme, "Update of news emails = %+v, %v; want them on, the rest kept", got, err)
	// A new account hasn't taken the guided tour; finishing it sticks, and
	// clearing it again (the rerun setting) brings it back.
	assert.False(t, got.TourCompleted, "the tour should be pending for a new account")
	got = must.OK(settings.Update(ctx, user.ID, SettingsPatch{TourCompleted: &on}))(t)
	require.True(t, got.TourCompleted, "Update of the tour = %+v, %v; want it completed, the rest kept", got, err)
	require.True(t, got.NewsEmails, "Update of the tour = %+v, %v; want it completed, the rest kept", got, err)
	off := false
	got = must.OK(settings.Update(ctx, user.ID, SettingsPatch{TourCompleted: &off}))(t)
	require.False(t, got.TourCompleted, "rerun of the tour = %+v, %v; want it pending again", got, err)
	// Push reminders: the hour and the time zone are checked, the time
	// zone against the ones Postgres knows, which the sweep needs.
	hour, zone := int16(7), "Europe/Zurich"
	got = must.OK(settings.Update(ctx, user.ID, SettingsPatch{PushReminders: &on, ReminderHour: &hour, TimeZone: &zone}))(t)
	assert.True(t, got.PushReminders, "push reminders on")
	assert.Equal(t, int16(7), got.ReminderHour)
	assert.Equal(t, zone, got.TimeZone)
	assert.True(t, got.PushAnnouncements, "announcements on by default")
	badHour, badZone := int16(24), "Mars/Olympus_Mons"
	_, err = settings.Update(ctx, user.ID, SettingsPatch{ReminderHour: &badHour})
	require.ErrorIs(t, err, ErrInvalidSettings, "hour 24")
	_, err = settings.Update(ctx, user.ID, SettingsPatch{TimeZone: &badZone})
	require.ErrorIs(t, err, ErrInvalidSettings, "an unknown time zone")
	// Settings are per user.
	other, _ := settings.Get(ctx, createTestUser(t, q).ID)
	assert.False(t, other.PracticeReminders, "another user's settings changed too")
}
