package service

import (
	"context"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestUseCommunityPreservesCatalogAndResolvesOldLinks(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	s := NewTrickService(q, pool)
	lists := NewListService(q, pool)
	createTestCommunity(t, q)
	author, publisher, reader := createTestUser(t, q), createTestUser(t, q), createTestUser(t, q)
	target := must.OK(s.Create(ctx, publisher.ID, newTestUUID(t), TrickFields{Siteswap: "441", Name: new("Shower")}))(t)
	target = must.OK(s.Publish(ctx, publisher, target.ID, "Shower", "An early crossing throw."))(t)
	private := must.OK(s.Create(ctx, author.ID, newTestUUID(t), TrickFields{Siteswap: "144", Name: new("My practice copy")}))(t)
	old := must.OK(s.Create(ctx, author.ID, newTestUUID(t), named("Old copy")))(t)
	must.OK(s.Merge(ctx, author.ID, private.ID, []pgtype.UUID{old.ID}, TrickFields{Siteswap: "441", Name: new("My practice copy")}))(t)

	_, err := s.GetDetail(ctx, reader.ID, old.ID)
	require.ErrorIs(t, err, ErrNotFound, "a private redirect checks destination visibility")
	must.OK(s.AddLink(ctx, author.ID, private.ID, newTestUUID(t), dbgen.LinkKindSource, "https://example.test/personal", nil))(t)
	must.OK(s.AddReference(ctx, author.ID, private.ID, newTestUUID(t), target.ID, dbgen.RefKindRelated))(t)

	list := must.OK(lists.Create(ctx, author.ID, newTestUUID(t), ListFields{Name: "Practice", Visibility: dbgen.ListVisibilityPublic}))(t)
	require.NoError(t, lists.AddTrick(ctx, author.ID, list.ID, private.ID))
	require.NoError(t, lists.AddTrick(ctx, author.ID, list.ID, target.ID))
	before := must.OK(lists.Entries(ctx, author.ID, list.ID))(t)
	require.Len(t, before, 2)
	must.OK(s.SetNote(ctx, author.ID, private.ID, new("Private copy note"), nil))(t)
	must.OK(s.SetNote(ctx, author.ID, target.ID, new("My catalog note"), nil))(t)
	must.OK(s.SetNote(ctx, reader.ID, private.ID, new("Reader's note"), nil))(t)
	must.OK(s.SetNote(ctx, publisher.ID, target.ID, new("Publisher's note"), nil))(t)

	practice := NewPracticeLogService(q, pool)
	log := func(user, trick pgtype.UUID, catches float64) dbgen.PracticeLog {
		return must.OK(practice.Create(ctx, user, CreateLogParams{
			ID: newTestUUID(t), TrickID: trick, Metric: dbgen.MetricCatches, Grain: dbgen.GrainSummary,
			Attempts: 1, SumValue: &catches, MaxValue: &catches, MinValue: &catches, PerformedAt: time.Now(),
		}))(t)
	}
	log(author.ID, private.ID, 5)
	log(author.ID, target.ID, 8)
	readerLog := log(reader.ID, target.ID, 10)

	preview := must.OK(s.PreviewPublication(ctx, author, private.ID))(t)
	require.Len(t, preview.Matches, 1)
	assert.True(t, preview.Matches[0].CanUse)
	_, err = s.UseCommunity(ctx, reader.ID, private.ID, target.ID)
	require.ErrorIs(t, err, ErrForbidden)

	merged := must.OK(s.UseCommunity(ctx, author.ID, private.ID, target.ID))(t)
	assert.Equal(t, target, merged, "the catalog trick's row is unchanged")
	assert.Equal(t, target, must.OK(s.UseCommunity(ctx, author.ID, private.ID, target.ID))(t), "retry resolves the same merge")
	for _, id := range []pgtype.UUID{old.ID, private.ID} {
		assert.Equal(t, target.ID, must.OK(s.GetDetail(ctx, pgtype.UUID{}, id))(t).ID)
		_, err := s.GetReadable(ctx, author.ID, id)
		require.ErrorIs(t, err, ErrNotFound, "old IDs cannot be used in a write")
	}
	assert.Empty(t, must.OK(s.ListLinks(ctx, author.ID, target.ID))(t))
	assert.Empty(t, must.OK(s.ListReferences(ctx, author.ID, target.ID))(t))
	assert.Equal(t, "My catalog note\n\nPrivate copy note", must.OK(s.GetNote(ctx, author.ID, target.ID))(t).Note.String)
	assert.Equal(t, "Reader's note", must.OK(s.GetNote(ctx, reader.ID, target.ID))(t).Note.String)
	assert.Equal(t, "Publisher's note", must.OK(s.GetNote(ctx, publisher.ID, target.ID))(t).Note.String)
	after := must.OK(lists.Entries(ctx, author.ID, list.ID))(t)
	require.Len(t, after, 1)
	assert.Equal(t, before[1].ID, after[0].ID)
	assert.Equal(t, before[1].Position, after[0].Position)
	logs := must.OK(q.ListLiveLogsOfTricks(ctx, []pgtype.UUID{target.ID}))(t)
	require.Len(t, logs, 2)
	for _, got := range logs {
		if got.UserID == author.ID {
			assert.EqualValues(t, 2, got.Attempts)
			assert.InDelta(t, 13, *numericToFloat64(got.SumValue), 0.001)
		} else {
			assert.Equal(t, readerLog, got)
		}
	}
	var events int
	require.NoError(t, pool.QueryRow(ctx, "SELECT count(*) FROM trick_publications WHERE publisher_id = $1", author.ID).Scan(&events))
	assert.Zero(t, events, "using the existing trick does not consume a publication")
}

func TestUseCommunityRejectsIncompatibleAndPrivateTargets(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	s := NewTrickService(q, pool)
	createTestCommunity(t, q)
	author := createTestUser(t, q)
	source := must.OK(s.Create(ctx, author.ID, newTestUUID(t), TrickFields{Siteswap: "3", Name: new("Cascade")}))(t)
	other := must.OK(s.Create(ctx, author.ID, newTestUUID(t), TrickFields{Siteswap: "4", Name: new("Other")}))(t)
	_, err := s.UseCommunity(ctx, author.ID, source.ID, other.ID)
	require.ErrorIs(t, err, ErrNotFound)
	must.OK(s.Publish(ctx, author, other.ID, "Cascade", ""))(t)
	_, err = s.UseCommunity(ctx, author.ID, source.ID, other.ID)
	require.ErrorIs(t, err, ErrInvalidMerge, "the same name cannot move records to a different siteswap")
	assert.Equal(t, source.ID, must.OK(s.GetDetail(ctx, author.ID, source.ID))(t).ID)
}
