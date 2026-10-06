package service

import (
	"context"
	"testing"
	"time"
)

func TestStatsService_SnoozeHidesSuggestions(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	stats := NewStatsService(q)
	settings := NewSettingsService(q)
	ctx := context.Background()
	owner := createTestUser(t, q)

	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named(uniqueName(t, "stale")))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	suggested := func(excludeSnoozed bool) bool {
		rows, err := stats.LeastRecentlyPracticed(ctx, owner.ID, 500, excludeSnoozed)
		if err != nil {
			t.Fatalf("LeastRecentlyPracticed: %v", err)
		}
		for _, r := range rows {
			if r.Trick.ID == trick.ID {
				return true
			}
		}
		return false
	}
	if !suggested(true) {
		t.Fatal("a never practiced trick isn't suggested")
	}

	week := int32(7)
	if _, err := settings.Update(ctx, owner.ID, SettingsPatch{SnoozeDays: &week}); err != nil {
		t.Fatalf("settings: %v", err)
	}
	until, err := stats.Snooze(ctx, owner.ID, trick.ID)
	if err != nil {
		t.Fatalf("Snooze: %v", err)
	}
	if d := time.Until(until); d < 6*24*time.Hour || d > 8*24*time.Hour {
		t.Errorf("snoozed until %v, want a week from now", until)
	}
	if suggested(true) {
		t.Error("a snoozed trick is still suggested")
	}
	if !suggested(false) {
		t.Error("a snoozed trick is left out where snoozes don't apply (the trick picker)")
	}

	if err := stats.Unsnooze(ctx, owner.ID, trick.ID); err != nil {
		t.Fatalf("Unsnooze: %v", err)
	}
	if !suggested(true) {
		t.Error("an unsnoozed trick isn't suggested again")
	}
}
