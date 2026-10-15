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

// A snooze and an opt-out live in the same row, and on a never-graded
// trick both amount to "a row with no interval". Undoing the snooze must
// not take the opt-out with it: opting out is a decision about whether
// the trick is reviewed at all, not a preference about this month.
func TestStatsService_UnsnoozeKeepsAnOptOut(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	stats := NewStatsService(q)
	reviews := NewReviewService(pool, q, tricks)
	ctx := context.Background()
	owner := createTestUser(t, q)

	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named(uniqueName(t, "optedout")))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	if _, err := reviews.SetOptedOut(ctx, owner.ID, trick.ID, true); err != nil {
		t.Fatalf("SetOptedOut: %v", err)
	}
	if _, err := stats.Snooze(ctx, owner.ID, trick.ID); err != nil {
		t.Fatalf("Snooze: %v", err)
	}
	if err := stats.Unsnooze(ctx, owner.ID, trick.ID); err != nil {
		t.Fatalf("Unsnooze: %v", err)
	}

	review, err := q.GetTrickReview(ctx, dbgen.GetTrickReviewParams{UserID: owner.ID, TrickID: trick.ID})
	if err != nil {
		t.Fatalf("the review row is gone, and the opt-out with it: %v", err)
	}
	if !review.OptedOut {
		t.Error("undoing a snooze put an opted-out trick back into review")
	}
	// The snooze itself is lifted: an ungraded row has no interval to
	// fall back on, so the trick is simply due again.
	if review.DueAt.Time.After(time.Now()) {
		t.Errorf("due_at = %v, want the snooze lifted to now or earlier", review.DueAt.Time)
	}
}

// trick_snoozes was pruned of expired rows, because a snooze whose
// `until` had passed hid nothing and the table would otherwise keep a
// row per trick ever snoozed. A trick_review row whose due_at has passed
// means the opposite -- the trick is due -- so nothing prunes it, and a
// lapsed snooze has to leave the trick suggested rather than disappear.
func TestStatsService_LapsedSnoozeLeavesTheTrickDue(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	stats := NewStatsService(q)
	ctx := context.Background()
	owner := createTestUser(t, q)

	var ids []pgtype.UUID
	for _, name := range []string{"lapsed", "running", "fresh"} {
		trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named(uniqueName(t, name)))
		if err != nil {
			t.Fatalf("create trick: %v", err)
		}
		ids = append(ids, trick.ID)
	}
	now := time.Now()
	for i, due := range []time.Time{now.Add(-time.Hour), now.Add(time.Hour)} {
		if _, err := q.SnoozeTrick(ctx, dbgen.SnoozeTrickParams{
			UserID: owner.ID, TrickID: ids[i], DueAt: requiredTimestamptz(due), CreatedAt: requiredTimestamptz(now.AddDate(0, -1, 0)),
		}); err != nil {
			t.Fatalf("seed snooze: %v", err)
		}
	}

	if _, err := stats.Snooze(ctx, owner.ID, ids[2]); err != nil {
		t.Fatalf("Snooze: %v", err)
	}

	// Every row is still there: snoozing one trick does not tidy up
	// another's schedule.
	rows, err := pool.Query(ctx, "SELECT trick_id FROM trick_review WHERE user_id = $1 ORDER BY due_at", owner.ID)
	if err != nil {
		t.Fatalf("list reviews: %v", err)
	}
	left, err := pgx.CollectRows(rows, pgx.RowTo[pgtype.UUID])
	if err != nil {
		t.Fatalf("list reviews: %v", err)
	}
	if !slices.Equal(left, ids) {
		t.Errorf("review rows = %v, want all three %v", left, ids)
	}

	suggested, err := stats.LeastRecentlyPracticed(ctx, owner.ID, 500, true)
	if err != nil {
		t.Fatalf("LeastRecentlyPracticed: %v", err)
	}
	var seen []pgtype.UUID
	for _, r := range suggested {
		if slices.Contains(ids, r.Trick.ID) {
			seen = append(seen, r.Trick.ID)
		}
	}
	if want := ids[:1]; !slices.Equal(seen, want) {
		t.Errorf("suggested = %v, want only the lapsed one %v", seen, want)
	}
}

// A trick the user has queued needs no suggesting: they have already
// said they mean to practise it.
func TestStatsService_QueuedTrickIsNotSuggested(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	stats := NewStatsService(q)
	plans := NewPlanService(pool, q, tricks)
	ctx := context.Background()
	owner := createTestUser(t, q)

	queued, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named(uniqueName(t, "queued")))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	stale, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named(uniqueName(t, "stale")))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}

	upNext, err := plans.UpNext(ctx, owner.ID)
	if err != nil {
		t.Fatalf("UpNext: %v", err)
	}
	if _, err := plans.AddEntry(ctx, owner.ID, upNext.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &queued.ID,
	}); err != nil {
		t.Fatalf("AddEntry: %v", err)
	}

	suggested, err := stats.LeastRecentlyPracticed(ctx, owner.ID, 500, true)
	if err != nil {
		t.Fatalf("LeastRecentlyPracticed: %v", err)
	}
	var sawQueued, sawStale bool
	for _, r := range suggested {
		sawQueued = sawQueued || r.Trick.ID == queued.ID
		sawStale = sawStale || r.Trick.ID == stale.ID
	}
	if sawQueued {
		t.Error("a trick waiting in the queue was suggested again")
	}
	if !sawStale {
		t.Error("a trick nobody queued should still be suggested")
	}

	// The log form's picker wants every trick, queued or not.
	all, err := stats.LeastRecentlyPracticed(ctx, owner.ID, 500, false)
	if err != nil {
		t.Fatalf("LeastRecentlyPracticed without the filter: %v", err)
	}
	found := false
	for _, r := range all {
		found = found || r.Trick.ID == queued.ID
	}
	if !found {
		t.Error("the picker should still offer a queued trick")
	}
}
