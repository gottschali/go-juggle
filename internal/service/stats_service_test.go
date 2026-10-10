package service

import (
	"context"
	"slices"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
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

func TestStatsService_SnoozeClearsExpired(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	stats := NewStatsService(q)
	ctx := context.Background()
	owner := createTestUser(t, q)

	var ids []pgtype.UUID
	for _, name := range []string{"expired", "running", "fresh"} {
		trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named(uniqueName(t, name)))
		if err != nil {
			t.Fatalf("create trick: %v", err)
		}
		ids = append(ids, trick.ID)
	}
	now := time.Now()
	for i, until := range []time.Time{now.Add(-time.Hour), now.Add(time.Hour)} {
		if _, err := q.SnoozeTrick(ctx, dbgen.SnoozeTrickParams{
			UserID: owner.ID, TrickID: ids[i], Until: requiredTimestamptz(until), CreatedAt: requiredTimestamptz(now.AddDate(0, -1, 0)),
		}); err != nil {
			t.Fatalf("seed snooze: %v", err)
		}
	}

	if _, err := stats.Snooze(ctx, owner.ID, ids[2]); err != nil {
		t.Fatalf("Snooze: %v", err)
	}
	rows, err := pool.Query(ctx, "SELECT trick_id FROM trick_snoozes WHERE user_id = $1 ORDER BY until", owner.ID)
	if err != nil {
		t.Fatalf("list snoozes: %v", err)
	}
	left, err := pgx.CollectRows(rows, pgx.RowTo[pgtype.UUID])
	if err != nil {
		t.Fatalf("list snoozes: %v", err)
	}
	if want := ids[1:]; !slices.Equal(left, want) {
		t.Errorf("snoozes left = %v, want the running and the new one %v", left, want)
	}
}
