package service

import (
	"context"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/limits"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestWithdrawTrickPublicationRestoresOwnershipAndKeepsPublicationHistory(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	s := NewTrickService(q, pool)
	createTestCommunity(t, q)
	author, reader := createTestUser(t, q), createTestUser(t, q)
	private := must.OK(s.Create(ctx, author.ID, newTestUUID(t), named("Owned trick")))(t)
	related := must.OK(s.Create(ctx, author.ID, newTestUUID(t), named("Related trick")))(t)
	link := must.OK(s.AddLink(ctx, author.ID, private.ID, newTestUUID(t), dbgen.LinkKindSource, "https://example.test/trick", nil))(t)
	ref := must.OK(s.AddReference(ctx, author.ID, private.ID, newTestUUID(t), related.ID, dbgen.RefKindRelated))(t)
	must.OK(s.SetNote(ctx, author.ID, private.ID, new("Personal note"), nil))(t)
	for range limits.PublicationsPerAccount - 1 {
		require.NoError(t, q.RecordTrickPublication(ctx, dbgen.RecordTrickPublicationParams{
			ID: newTestUUID(t), PublisherID: author.ID, PublishedAt: requiredTimestamptz(time.Now().Add(-time.Hour)),
		}))
	}
	published := must.OK(s.Publish(ctx, author, private.ID, "Owned trick", ""))(t)
	_, err := s.WithdrawPublication(ctx, reader.ID, published.ID)
	require.ErrorIs(t, err, ErrForbidden)

	restored := must.OK(s.WithdrawPublication(ctx, author.ID, published.ID))(t)
	assert.Equal(t, private.ID, restored.ID)
	assert.Equal(t, author.ID, restored.OwnerID)
	assert.Equal(t, dbgen.TrickVisibilityPrivate, restored.Visibility)
	assert.False(t, restored.PublishedBy.Valid)
	assert.Equal(t, restored, must.OK(s.WithdrawPublication(ctx, author.ID, private.ID))(t), "withdrawal can be retried")
	assert.Equal(t, author.ID, must.OK(q.GetTrickLink(ctx, link.ID))(t).CreatedBy)
	assert.Equal(t, author.ID, must.OK(q.GetTrickReference(ctx, ref.ID))(t).CreatedBy)
	assert.Equal(t, "Personal note", must.OK(s.GetNote(ctx, author.ID, private.ID))(t).Note.String)
	_, err = s.GetReadable(ctx, pgtype.UUID{}, private.ID)
	require.ErrorIs(t, err, ErrNotFound)

	// Simulate a note save that passed its access check before withdrawal.
	_, err = q.UpsertTrickNote(ctx, dbgen.UpsertTrickNoteParams{
		UserID: reader.ID, TrickID: private.ID, Note: nonEmptyText(new("Stale write")),
		CreatedAt: requiredTimestamptz(time.Now()),
	})
	require.ErrorIs(t, dbError("save note", err), ErrCommunityWithdrawn)

	_, err = s.Publish(ctx, author, private.ID, "Owned trick", "")
	var rate limits.RateError
	require.ErrorAs(t, err, &rate)
	_, err = pool.Exec(ctx, "UPDATE trick_publications SET published_at = now() - interval '25 hours' WHERE publisher_id = $1", author.ID)
	require.NoError(t, err)
	assert.Equal(t, private.ID, must.OK(s.Publish(ctx, author, private.ID, "Owned trick", ""))(t).ID)
	var events int
	require.NoError(t, pool.QueryRow(ctx, "SELECT count(*) FROM trick_publications WHERE publisher_id = $1", author.ID).Scan(&events))
	assert.Equal(t, limits.PublicationsPerAccount+1, events, "republishing after the window consumes a new slot")
}

func TestWithdrawTrickPublicationSerializesWithLibraryUse(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	s := NewTrickService(q, pool)
	createTestCommunity(t, q)
	author, reader := createTestUser(t, q), createTestUser(t, q)
	private := must.OK(s.Create(ctx, author.ID, newTestUUID(t), named("Community trick")))(t)
	published := must.OK(s.Publish(ctx, author, private.ID, "Community trick", ""))(t)

	tag := must.OK(NewTagService(q).Create(ctx, reader.ID, newTestUUID(t), "Routine", nil))(t)
	writer := must.OK(pool.Begin(ctx))(t)
	defer func() { _ = writer.Rollback(ctx) }()
	must.OK(q.WithTx(writer).AddTrickTag(ctx, dbgen.AddTrickTagParams{
		TrickID: published.ID, TagID: tag.ID, TaggedBy: reader.ID, CreatedAt: requiredTimestamptz(time.Now()),
	}))(t)
	_, err := pool.Exec(ctx, "SELECT id FROM tricks WHERE id = $1 FOR NO KEY UPDATE NOWAIT", published.ID)
	var lockError *pgconn.PgError
	require.ErrorAs(t, err, &lockError)
	assert.Equal(t, "55P03", lockError.Code, "withdrawing waits for membership writes")
	require.NoError(t, writer.Commit(ctx))

	_, err = pool.Exec(ctx, "UPDATE trick_library SET archived_at = now() WHERE user_id = $1 AND trick_id = $2", reader.ID, published.ID)
	require.NoError(t, err)
	_, err = s.WithdrawPublication(ctx, author.ID, published.ID)
	require.ErrorIs(t, err, ErrCommunityInUse, "archived entries still protect community access")
	assert.Equal(t, published, must.OK(s.GetReadable(ctx, pgtype.UUID{}, published.ID))(t))
}

func TestWithdrawTrickPublicationPreservesPublicEntryOnPrivateNameConflict(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	s := NewTrickService(q, pool)
	createTestCommunity(t, q)
	author := createTestUser(t, q)
	private := must.OK(s.Create(ctx, author.ID, newTestUUID(t), named("Cascade")))(t)
	public := must.OK(s.Publish(ctx, author, private.ID, "Cascade", ""))(t)
	must.OK(s.Create(ctx, author.ID, newTestUUID(t), named("Cascade")))(t)
	_, err := s.WithdrawPublication(ctx, author.ID, public.ID)
	require.ErrorIs(t, err, ErrTrickNameTaken)
	assert.Equal(t, public, must.OK(s.GetReadable(ctx, pgtype.UUID{}, public.ID))(t))
}

func TestWithdrawTrickPublicationCountsActivityFromBeforePublication(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	s := NewTrickService(q, pool)
	lists := NewListService(q, pool)
	createTestCommunity(t, q)
	author, reader := createTestUser(t, q), createTestUser(t, q)
	private := must.OK(s.Create(ctx, author.ID, newTestUUID(t), named("Shared trick")))(t)
	list := must.OK(lists.Create(ctx, author.ID, newTestUUID(t), ListFields{
		Name: "Shared practice", Visibility: dbgen.ListVisibilityPublic,
	}))(t)
	require.NoError(t, lists.AddTrick(ctx, author.ID, list.ID, private.ID))
	tags := NewTagService(q)
	tag := must.OK(tags.Create(ctx, reader.ID, newTestUUID(t), "Routine", nil))(t)
	require.NoError(t, tags.AssignToTrick(ctx, private.ID, tag.ID, reader.ID))
	assert.Empty(t, must.OK(s.Library(ctx, reader.ID))(t), "the private shared trick is outside the reader's library")

	published := must.OK(s.Publish(ctx, author, private.ID, "Shared trick", ""))(t)
	require.Len(t, must.OK(s.Library(ctx, reader.ID))(t), 1)
	_, err := s.WithdrawPublication(ctx, author.ID, published.ID)
	require.ErrorIs(t, err, ErrCommunityInUse)
}
