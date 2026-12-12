package service

import (
	"context"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestTrickLibraryListActivity(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	tricks := NewTrickService(q, pool)
	lists := NewListService(q, pool)
	author, curator, reader := createTestUser(t, q), createTestUser(t, q), createTestUser(t, q)
	public := must.OK(tricks.Create(ctx, author.ID, newTestUUID(t), named("community trick")))(t)
	private := must.OK(tricks.Create(ctx, author.ID, newTestUUID(t), named("private trick")))(t)
	assert.Equal(t, dbgen.TrickVisibilityPrivate, public.Visibility)
	_, err := pool.Exec(ctx, "UPDATE tricks SET visibility = 'public' WHERE id = $1", public.ID)
	require.NoError(t, err)

	const lookup = "SELECT archived_at FROM trick_library WHERE user_id = $1 AND trick_id = $2"
	var archived pgtype.Timestamptz
	require.NoError(t, pool.QueryRow(ctx, lookup, author.ID, private.ID).Scan(&archived), "creation adds the owner's membership")
	_, err = tricks.GetReadable(ctx, reader.ID, private.ID)
	require.ErrorIs(t, err, ErrNotFound)
	must.OK(tricks.GetReadable(ctx, reader.ID, public.ID))(t)
	readable := must.OK(tricks.ListReadable(ctx, reader.ID))(t)
	require.Len(t, readable, 1)
	assert.Equal(t, public.ID, readable[0].ID)
	fork := must.OK(tricks.Fork(ctx, reader.ID, public.ID, newTestUUID(t)))(t)
	assert.Equal(t, dbgen.TrickVisibilityPrivate, fork.Visibility)
	_, err = tricks.GetReadable(ctx, curator.ID, fork.ID)
	require.ErrorIs(t, err, ErrNotFound)

	source := must.OK(lists.Create(ctx, author.ID, newTestUUID(t), ListFields{Name: "source", Visibility: dbgen.ListVisibilityPublic}))(t)
	require.NoError(t, lists.AddTrick(ctx, author.ID, source.ID, private.ID))
	list := must.OK(lists.Create(ctx, curator.ID, newTestUUID(t), ListFields{Name: "curated", Visibility: dbgen.ListVisibilityPublic}))(t)
	must.OK(lists.AddItem(ctx, curator.ID, list.ID, NewListItem{ID: newTestUUID(t), Note: "Warm up first"}))(t)
	require.NoError(t, lists.AddTrick(ctx, curator.ID, list.ID, private.ID))
	require.ErrorIs(t, pool.QueryRow(ctx, lookup, curator.ID, private.ID).Scan(&archived), pgx.ErrNoRows)

	entry := must.OK(lists.AddItem(ctx, curator.ID, list.ID, NewListItem{ID: newTestUUID(t), TrickID: public.ID}))(t)
	require.NoError(t, pool.QueryRow(ctx, lookup, curator.ID, public.ID).Scan(&archived))
	assert.False(t, archived.Valid)
	require.NoError(t, lists.Follow(ctx, reader.ID, list.ID))
	must.OK(lists.Entries(ctx, reader.ID, list.ID))(t)
	require.NoError(t, lists.Tick(ctx, reader.ID, list.ID, entry.ID, true))
	require.ErrorIs(t, pool.QueryRow(ctx, lookup, reader.ID, public.ID).Scan(&archived), pgx.ErrNoRows)

	at := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	_, err = pool.Exec(ctx, "UPDATE trick_library SET archived_at = $3 WHERE user_id = $1 AND trick_id = $2", curator.ID, public.ID, at)
	require.NoError(t, err)
	require.NoError(t, lists.RemoveItem(ctx, curator.ID, list.ID, entry.ID))
	require.NoError(t, lists.AddTrick(ctx, curator.ID, list.ID, public.ID))
	must.OK(tricks.SetNote(ctx, curator.ID, public.ID, new("Practice on both sides"), nil))(t)
	require.NoError(t, pool.QueryRow(ctx, lookup, curator.ID, public.ID).Scan(&archived))
	require.True(t, archived.Valid)
	assert.True(t, at.Equal(archived.Time), "activity preserves the original archive time")
}

func TestGuestAdoptionCombinesTrickLibrary(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	tricks := NewTrickService(q, pool)
	account, community := createTestUser(t, q), createTestUser(t, q)
	guest, _, err := NewAuthService(q).CreateGuest(ctx)
	require.NoError(t, err)
	public := must.OK(tricks.Create(ctx, community.ID, newTestUUID(t), named("public")))(t)
	private := must.OK(tricks.Create(ctx, guest.ID, newTestUUID(t), named("guest's private trick")))(t)
	_, err = pool.Exec(ctx, "UPDATE tricks SET visibility = 'public' WHERE id = $1", public.ID)
	require.NoError(t, err)
	earlier := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	later := earlier.Add(time.Hour)
	must.OK(tricks.SetNote(ctx, guest.ID, public.ID, new("Guest note"), nil))(t)
	must.OK(tricks.SetNote(ctx, account.ID, public.ID, new("Account note"), nil))(t)
	const setDates = "UPDATE trick_library SET added_at = $3, archived_at = $4 WHERE user_id = $1 AND trick_id = $2"
	guestEntry := must.OK(pool.Exec(ctx, setDates, guest.ID, public.ID, earlier, later))(t)
	accountEntry := must.OK(pool.Exec(ctx, setDates, account.ID, public.ID, later, nil))(t)
	require.EqualValues(t, 1, guestEntry.RowsAffected(), "a guest's note adds the public trick")
	require.EqualValues(t, 1, accountEntry.RowsAffected(), "an account's note adds the public trick")
	_, err = pool.Exec(ctx, "UPDATE trick_library SET archived_at = $3 WHERE user_id = $1 AND trick_id = $2", guest.ID, private.ID, later)
	require.NoError(t, err)
	require.NoError(t, NewGuestMergeService(q, pool).Adopt(ctx, guest.ID, account.ID))

	const lookup = "SELECT added_at, archived_at FROM trick_library WHERE user_id = $1 AND trick_id = $2"
	var added time.Time
	var archived pgtype.Timestamptz
	require.NoError(t, pool.QueryRow(ctx, lookup, account.ID, public.ID).Scan(&added, &archived))
	assert.True(t, earlier.Equal(added))
	assert.False(t, archived.Valid, "either active membership keeps the entry active")
	require.NoError(t, pool.QueryRow(ctx, lookup, account.ID, private.ID).Scan(&added, &archived))
	require.True(t, archived.Valid)
	assert.True(t, later.Equal(archived.Time), "ownership transfer preserves an archived entry")
	require.ErrorIs(t, pool.QueryRow(ctx, lookup, guest.ID, public.ID).Scan(&added, &archived), pgx.ErrNoRows)
}
