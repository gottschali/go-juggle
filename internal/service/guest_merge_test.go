package service

import (
	"context"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
)

func TestGuestMergeService_AdoptMovesWhatTheGuestMade(t *testing.T) {
	q, pool := newTestDB(t)
	auth := NewAuthService(q)
	tricks := NewTrickService(q, pool)
	sessions := NewPracticeSessionService(pool, q)
	logs := NewPracticeLogService(q, pool)
	lists := NewListService(q, pool)
	merge := NewGuestMergeService(q, pool)
	ctx := context.Background()

	account := createTestUser(t, q)
	guest, _, err := auth.CreateGuest(ctx)
	require.NoError(t, err, "CreateGuest")

	// The guest's practice: a trick of its own, a list, a session with a log.
	own := must.OK(tricks.Create(ctx, guest.ID, newTestUUID(t), named("guest only")))(t, "guest trick")
	must.OK(lists.Create(ctx, guest.ID, newTestUUID(t), ListFields{Name: "warmup", Visibility: dbgen.ListVisibilityPrivate}))(t, "guest list")
	session := must.OK(sessions.Create(ctx, guest.ID, newTestUUID(t), time.Now().Add(-time.Hour), nil, nil))(t, "guest session")
	value := 30.0
	must.OK(logs.Create(ctx, guest.ID, CreateLogParams{
		ID: newTestUUID(t), SessionID: session.ID, TrickID: own.ID, Metric: dbgen.MetricCatches,
		Grain: dbgen.GrainObservation, Attempts: 1, SumValue: &value, MaxValue: &value, MinValue: &value,
		PerformedAt: time.Now(),
	}))(t, "guest log")
	// And a trick the account has too, with a log on each side.
	shared := must.OK(tricks.Create(ctx, account.ID, newTestUUID(t), named("cascade")))(t, "account trick")
	guestShared := must.OK(tricks.Create(ctx, guest.ID, newTestUUID(t), named("cascade")))(t, "guest's same trick")
	must.OK(logs.Create(ctx, guest.ID, CreateLogParams{
		ID: newTestUUID(t), SessionID: session.ID, TrickID: guestShared.ID, Metric: dbgen.MetricCatches,
		Grain: dbgen.GrainObservation, Attempts: 1, SumValue: &value, MaxValue: &value, MinValue: &value,
		PerformedAt: time.Now(),
	}))(t, "guest log on the shared trick")

	require.NoError(t, merge.Adopt(ctx, guest.ID, account.ID), "Adopt")

	_, err = q.GetUserByID(ctx, guest.ID)
	require.Error(t, err, "the guest is gone")
	accountTricks := must.OK(tricks.List(ctx, account.ID))(t, "List")
	names := map[string]int{}
	for _, tr := range accountTricks {
		names[tr.Name.String]++
	}
	assert.Equal(t, 1, names["guest only"], "the guest's own trick came over")
	assert.Equal(t, 1, names["cascade"], "the same trick became one")
	got := must.OK(sessions.List(ctx, account.ID))(t, "sessions")
	require.Len(t, got, 1, "the session came over")
	moved := must.OK(logs.ListBySession(ctx, account.ID, session.ID))(t, "logs")
	assert.Len(t, moved, 2, "both logs are in the session, the shared trick's now on the account's trick")
	for _, l := range moved {
		assert.NotEqual(t, guestShared.ID, l.TrickID, "no log is left on the folded trick")
	}
	_ = shared
	libs := must.OK(lists.Library(ctx, account.ID))(t, "library")
	found := false
	for _, l := range libs {
		found = found || l.Name == "warmup"
	}
	assert.True(t, found, "the list came over")
}

func TestGuestMergeService_AdoptKeepsTheAccountsOwnWhereOnlyOneCanStay(t *testing.T) {
	q, pool := newTestDB(t)
	auth := NewAuthService(q)
	settings := NewSettingsService(q)
	merge := NewGuestMergeService(q, pool)
	ctx := context.Background()

	account := createTestUser(t, q)
	guest, _, err := auth.CreateGuest(ctx)
	require.NoError(t, err, "CreateGuest")
	days := int32(7)
	must.OK(settings.Update(ctx, account.ID, SettingsPatch{SnoozeDays: &days}))(t, "account settings")
	other := int32(2)
	must.OK(settings.Update(ctx, guest.ID, SettingsPatch{SnoozeDays: &other}))(t, "guest settings")

	require.NoError(t, merge.Adopt(ctx, guest.ID, account.ID), "Adopt")
	got := must.OK(settings.Get(ctx, account.ID))(t, "settings")
	assert.EqualValues(t, 7, got.SnoozeDays, "the account's settings win")

	require.ErrorIs(t, merge.Adopt(ctx, account.ID, account.ID), ErrGuestMergeSelf)
}

func TestGuestMergeService_AdoptWhenBothKeepRowsOnATrickNeitherOwns(t *testing.T) {
	q, pool := newTestDB(t)
	auth := NewAuthService(q)
	tricks := NewTrickService(q, pool)
	tags := NewTagService(q)
	merge := NewGuestMergeService(q, pool)
	ctx := context.Background()

	owner := createTestUser(t, q)
	account := createTestUser(t, q)
	guest, _, err := auth.CreateGuest(ctx)
	require.NoError(t, err, "CreateGuest")
	// A trick of a third user that both read (like a built-in one), snoozed by both.
	shared := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), named("someone else's")))(t, "trick")
	for _, user := range []dbgen.User{account, guest} {
		_, err := q.SnoozeTrick(ctx, dbgen.SnoozeTrickParams{
			UserID: user.ID, TrickID: shared.ID,
			DueAt:     requiredTimestamptz(time.Now().Add(24 * time.Hour)),
			CreatedAt: requiredTimestamptz(time.Now()),
		})
		require.NoError(t, err, "snooze")
	}
	// A tag name both have, merged twice: the second merge's rename must not collide with the first's.
	for range 2 {
		g, _, err := auth.CreateGuest(ctx)
		require.NoError(t, err, "CreateGuest")
		for _, owner := range []dbgen.User{account, g} {
			_, err := tags.Create(ctx, owner.ID, newTestUUID(t), "warm-up", nil)
			if owner.ID == account.ID && err != nil {
				continue // the account has it from the first round
			}
			require.NoError(t, err, "tag")
		}
		require.NoError(t, merge.Adopt(ctx, g.ID, account.ID), "Adopt with a tag name in common")
	}
	require.NoError(t, merge.Adopt(ctx, guest.ID, account.ID), "Adopt with a snooze in common")

	var n int
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM trick_review WHERE user_id = $1`, account.ID).Scan(&n))
	assert.Equal(t, 1, n, "the account's snooze stays, the guest's is dropped")
}

func TestGuestMergeService_AdoptKeepsOneOfTheSameRecordedSession(t *testing.T) {
	r := newRecordingTest(t)
	guest, _, err := NewAuthService(r.q).CreateGuest(t.Context())
	require.NoError(t, err, "CreateGuest")
	run := `{"n":1,"at":60,"siteswap":"531","catches":20}`
	kept := r.send(r.doc("same", time.Hour, run))
	// The same file, imported before logging in; and one only the guest has.
	must.OK(r.s.Import(t.Context(), guest.ID, r.doc("same", time.Hour, run)))(t)
	own := must.OK(r.s.Import(t.Context(), guest.ID, r.doc("guest's", time.Hour, run)))(t)

	require.NoError(t, r.merge.Adopt(t.Context(), guest.ID, r.user), "Adopt")

	sessions := must.OK(r.q.ListPracticeSessionsByUser(t.Context(), r.user))(t)
	ids := []pgtype.UUID{}
	for _, s := range sessions {
		ids = append(ids, s.ID)
	}
	assert.ElementsMatch(t, []pgtype.UUID{kept.SessionID, own.SessionID}, ids)
	assert.Len(t, must.OK(r.s.Unsorted(t.Context(), r.user))(t), 2, "the runs of both are still to sort")
}
