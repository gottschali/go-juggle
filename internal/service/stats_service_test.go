package service

import (
	"context"
	"slices"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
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

	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("stale"))
	require.NoError(t, err, "create trick")
	suggested := func(excludeSnoozed bool) bool {
		rows := must.OK(stats.LeastRecentlyPracticed(ctx, owner.ID, 500, excludeSnoozed))(t, "LeastRecentlyPracticed")
		for _, r := range rows {
			if r.Trick.ID == trick.ID {
				return true
			}
		}
		return false
	}
	require.True(t, suggested(true), "a never practiced trick isn't suggested")

	week := int32(7)
	must.OK(settings.Update(ctx, owner.ID, SettingsPatch{SnoozeDays: &week}))(t, "settings")
	until, err := stats.Snooze(ctx, owner.ID, trick.ID)
	require.NoError(t, err, "Snooze")
	d := time.Until(until)
	assert.GreaterOrEqual(t, d, 6*24*time.Hour, "snoozed until %v, want a week from now", until)
	assert.LessOrEqual(t, d, 8*24*time.Hour, "snoozed until %v, want a week from now", until)
	assert.False(t, suggested(true), "a snoozed trick is still suggested")
	assert.True(t, suggested(false), "a snoozed trick is left out where snoozes don't apply (the trick picker)")

	require.NoError(t, stats.Unsnooze(ctx, owner.ID, trick.ID), "Unsnooze")
	assert.True(t, suggested(true), "an unsnoozed trick isn't suggested again")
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

	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("optedout"))
	require.NoError(t, err, "create trick")
	must.OK(reviews.SetOptedOut(ctx, owner.ID, trick.ID, true))(t, "SetOptedOut")
	must.OK(stats.Snooze(ctx, owner.ID, trick.ID))(t, "Snooze")
	require.NoError(t, stats.Unsnooze(ctx, owner.ID, trick.ID), "Unsnooze")

	review := must.OK(q.GetTrickReview(ctx, dbgen.GetTrickReviewParams{UserID: owner.ID, TrickID: trick.ID}))(t, "the review row is gone, and the opt-out with it")
	assert.True(t, review.OptedOut, "undoing a snooze put an opted-out trick back into review")
	// The snooze itself is lifted: an ungraded row has no interval to
	// fall back on, so the trick is simply due again.
	assert.False(t, review.DueAt.Time.After(time.Now()))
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
		trick := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), named(name)))(t, "create trick")
		ids = append(ids, trick.ID)
	}
	now := time.Now()
	for i, due := range []time.Time{now.Add(-time.Hour), now.Add(time.Hour)} {
		must.OK(q.SnoozeTrick(ctx, dbgen.SnoozeTrickParams{
			UserID: owner.ID, TrickID: ids[i], DueAt: requiredTimestamptz(due), CreatedAt: requiredTimestamptz(now.AddDate(0, -1, 0)),
		}))(t, "seed snooze")
	}

	_, err := stats.Snooze(ctx, owner.ID, ids[2])
	require.NoError(t, err, "Snooze")

	// Every row is still there: snoozing one trick does not tidy up
	// another's schedule.
	rows, err := pool.Query(ctx, "SELECT trick_id FROM trick_review WHERE user_id = $1 ORDER BY due_at", owner.ID)
	require.NoError(t, err, "list reviews")
	left, err := pgx.CollectRows(rows, pgx.RowTo[pgtype.UUID])
	require.NoError(t, err, "list reviews")
	assert.Equal(t, ids, left)

	suggested := must.OK(stats.LeastRecentlyPracticed(ctx, owner.ID, 500, true))(t, "LeastRecentlyPracticed")
	var seen []pgtype.UUID
	for _, r := range suggested {
		if slices.Contains(ids, r.Trick.ID) {
			seen = append(seen, r.Trick.ID)
		}
	}
	want := ids[:1]
	assert.Equal(t, want, seen)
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

	queued, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("queued"))
	require.NoError(t, err, "create trick")
	stale, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("stale"))
	require.NoError(t, err, "create trick")

	upNext, err := plans.UpNext(ctx, owner.ID)
	require.NoError(t, err, "UpNext")
	must.OK(plans.AddEntry(ctx, owner.ID, upNext.ID, newTestUUID(t), PlanEntry{
		Kind: dbgen.PlanItemKindTrick, TrickID: &queued.ID,
	}))(t, "AddEntry")

	suggested, err := stats.LeastRecentlyPracticed(ctx, owner.ID, 500, true)
	require.NoError(t, err, "LeastRecentlyPracticed")
	var sawQueued, sawStale bool
	for _, r := range suggested {
		sawQueued = sawQueued || r.Trick.ID == queued.ID
		sawStale = sawStale || r.Trick.ID == stale.ID
	}
	assert.False(t, sawQueued, "a trick waiting in the queue was suggested again")
	assert.True(t, sawStale, "a trick nobody queued should still be suggested")

	// The log form's picker wants every trick, queued or not.
	all := must.OK(stats.LeastRecentlyPracticed(ctx, owner.ID, 500, false))(t, "LeastRecentlyPracticed without the filter")
	found := false
	for _, r := range all {
		found = found || r.Trick.ID == queued.ID
	}
	assert.True(t, found, "the picker should still offer a queued trick")
}

func TestStatsService_MatchTricksByPractice(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	owner := createTestUser(t, q)
	other := createTestUser(t, q)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q, pool)
	stats := NewStatsService(q)

	trick := func(user pgtype.UUID, name string) pgtype.UUID {
		t.Helper()
		return must.OK(tricks.Create(ctx, user, newTestUUID(t), named(name)))(t).ID
	}
	from := time.Date(2026, 10, 12, 0, 0, 0, 0, time.UTC)
	until := from.AddDate(0, 0, 7)
	log := func(user, trickID pgtype.UUID, at time.Time, side dbgen.HandSide, catches float64, seconds *float64) pgtype.UUID {
		t.Helper()
		return must.OK(logs.Create(ctx, user, CreateLogParams{
			ID: newTestUUID(t), TrickID: trickID, PerformedAt: at,
			Grain: dbgen.GrainObservation, Metric: dbgen.MetricCatches, Attempts: 1,
			SumValue: &catches, MinValue: &catches, MaxValue: &catches,
			Side: dbgen.NullHandSide{HandSide: side, Valid: true}, DurationSeconds: seconds,
		}))(t).ID
	}
	matches := func(filter PracticeFilter) []pgtype.UUID {
		t.Helper()
		return must.OK(stats.MatchTricksByPractice(ctx, owner.ID, filter))(t)
	}

	historical := trick(owner.ID, "historical")
	justOutside := trick(owner.ID, "just outside")
	tooHigh := trick(owner.ID, "too high")
	unpracticed := trick(owner.ID, "unpracticed")
	stale := trick(owner.ID, "stale")
	foreign := trick(other.ID, "foreign")
	seconds := 75.0
	log(owner.ID, historical, from, dbgen.HandSideLeft, 110, &seconds)
	log(owner.ID, historical, until, dbgen.HandSideLeft, 250, nil)
	log(owner.ID, historical, from, dbgen.HandSideRight, 999, nil)
	log(owner.ID, justOutside, until, dbgen.HandSideLeft, 150, nil)
	log(owner.ID, tooHigh, from, dbgen.HandSideLeft, 251, nil)
	log(owner.ID, tooHigh, from, dbgen.HandSideLeft, 150, nil)
	log(owner.ID, stale, from.Add(-time.Second), dbgen.HandSideLeft, 40, nil)
	log(other.ID, foreign, from, dbgen.HandSideLeft, 180, nil)
	deleted := log(owner.ID, unpracticed, from, dbgen.HandSideLeft, 150, nil)
	require.NoError(t, logs.Delete(ctx, owner.ID, deleted))

	minimum, maximum := 100.0, 250.0
	during := &PracticedFilter{Mode: "during", From: &from, Until: &until}
	assert.ElementsMatch(t, []pgtype.UUID{historical, tooHigh}, matches(PracticeFilter{Practiced: during}))
	assert.Equal(t, []pgtype.UUID{historical}, matches(PracticeFilter{
		Record:    &PracticeRecordFilter{Metric: "catches", Side: "left", Min: &minimum, Max: &maximum},
		Practiced: during,
	}))
	assert.Equal(t, []pgtype.UUID{historical}, matches(PracticeFilter{
		Record: &PracticeRecordFilter{Metric: "duration", Min: &seconds, Max: &seconds},
	}))
	assert.Equal(t, []pgtype.UUID{unpracticed}, matches(PracticeFilter{
		Practiced: &PracticedFilter{Mode: "never"},
	}))
	assert.ElementsMatch(t, []pgtype.UUID{stale, unpracticed}, matches(PracticeFilter{
		Practiced: &PracticedFilter{Mode: "not-since", From: &from},
	}))
}

func TestStatsService_RecentPracticeDays(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	owner := createTestUser(t, q)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q, pool)
	stats := NewStatsService(q)
	trick := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), named("Cascade")))(t)
	day := time.Now().UTC().Truncate(24*time.Hour).AddDate(0, 0, -2)
	for _, at := range []time.Time{day, day.Add(time.Hour), day.AddDate(0, 0, 1), day.AddDate(0, -4, 0)} {
		must.OK(logs.Create(ctx, owner.ID, CreateLogParams{
			ID: newTestUUID(t), TrickID: trick.ID, Metric: dbgen.MetricCatches,
			Grain: dbgen.GrainObservation, Attempts: 1, MaxValue: new(10.0), PerformedAt: at,
		}))(t)
	}
	rows := must.OK(stats.LeastRecentlyPracticed(ctx, owner.ID, 10, false))(t)
	require.Len(t, rows, 1)
	assert.EqualValues(t, 2, rows[0].RecentPracticeDays)
}
