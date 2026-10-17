package service

import (
	"context"
	"testing"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

func TestSettingsService_DefaultsAndUpdate(t *testing.T) {
	q := newTestQueries(t)
	settings := NewSettingsService(q)
	ctx := context.Background()
	user := createTestUser(t, q)

	got, err := settings.Get(ctx, user.ID)
	if err != nil || got != DefaultSettings() {
		t.Fatalf("Get before any change = %+v, %v; want the defaults", got, err)
	}
	on := true
	if got, err = settings.Update(ctx, user.ID, SettingsPatch{PracticeReminders: &on}); err != nil || !got.PracticeReminders {
		t.Fatalf("Update = %+v, %v; want reminders on", got, err)
	}
	// An empty patch keeps what's there.
	if got, err = settings.Update(ctx, user.ID, SettingsPatch{}); err != nil || !got.PracticeReminders {
		t.Fatalf("empty Update = %+v, %v; want reminders still on", got, err)
	}
	if got, err = settings.Get(ctx, user.ID); err != nil || !got.PracticeReminders {
		t.Fatalf("Get after Update = %+v, %v; want reminders on", got, err)
	}
	dark := dbgen.ColorSchemeDark
	if got, err = settings.Update(ctx, user.ID, SettingsPatch{ColorScheme: &dark}); err != nil || got.ColorScheme != dark || !got.PracticeReminders {
		t.Fatalf("Update of the color scheme = %+v, %v; want dark, reminders still on", got, err)
	}
	// News emails are opt-in: off by default, on only when asked for.
	if got.NewsEmails {
		t.Error("news emails should be off until opted into")
	}
	if got, err = settings.Update(ctx, user.ID, SettingsPatch{NewsEmails: &on}); err != nil || !got.NewsEmails || got.ColorScheme != dark {
		t.Fatalf("Update of news emails = %+v, %v; want them on, the rest kept", got, err)
	}
	// A new account hasn't taken the guided tour; finishing it sticks, and
	// clearing it again (the rerun setting) brings it back.
	if got.TourCompleted {
		t.Error("the tour should be pending for a new account")
	}
	if got, err = settings.Update(ctx, user.ID, SettingsPatch{TourCompleted: &on}); err != nil || !got.TourCompleted || !got.NewsEmails {
		t.Fatalf("Update of the tour = %+v, %v; want it completed, the rest kept", got, err)
	}
	off := false
	if got, err = settings.Update(ctx, user.ID, SettingsPatch{TourCompleted: &off}); err != nil || got.TourCompleted {
		t.Fatalf("rerun of the tour = %+v, %v; want it pending again", got, err)
	}
	// Settings are per user.
	if other, _ := settings.Get(ctx, createTestUser(t, q).ID); other.PracticeReminders {
		t.Error("another user's settings changed too")
	}
}
