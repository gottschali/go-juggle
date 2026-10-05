package service

import (
	"context"
	"testing"
)

func TestSettingsService_DefaultsAndUpdate(t *testing.T) {
	q := newTestQueries(t)
	settings := NewSettingsService(q)
	ctx := context.Background()
	user := createTestUser(t, q)

	got, err := settings.Get(ctx, user.ID)
	if err != nil || got != (Settings{}) {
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
	// Settings are per user.
	if other, _ := settings.Get(ctx, createTestUser(t, q).ID); other.PracticeReminders {
		t.Error("another user's settings changed too")
	}
}
