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
	must.OK(s.AddLink(ctx, author.ID, private.ID, newTestUUID(t), dbgen.LinkKindSource, "https://example.test/personal", nil, nil))(t)
	must.OK(s.AddReference(ctx, author.ID, private.ID, newTestUUID(t), target.ID, dbgen.RefKindRelated))(t)

	list := must.OK(lists.Create(ctx, author.ID, newTestUUID(t), ListFields{Name: "Practice", Visibility: dbgen.ListVisibilityPublic}))(t)
	require.NoError(t, lists.AddTrick(ctx, author.ID, list.ID, private.ID))
	require.NoError(t, lists.AddTrick(ctx, author.ID, list.ID, target.ID))
	related := must.OK(s.Create(ctx, reader.ID, newTestUUID(t), named("Next trick")))(t)
	incoming := must.OK(s.AddReference(ctx, reader.ID, related.ID, newTestUUID(t), private.ID, dbgen.RefKindPrerequisite))(t)
	must.OK(s.AddReference(ctx, reader.ID, related.ID, newTestUUID(t), private.ID, dbgen.RefKindRelated))(t)
	duplicate := must.OK(s.AddReference(ctx, reader.ID, related.ID, newTestUUID(t), target.ID, dbgen.RefKindRelated))(t)
	readerList := must.OK(lists.Create(ctx, reader.ID, newTestUUID(t), ListFields{Name: "My practice", Visibility: dbgen.ListVisibilityPrivate}))(t)
	require.NoError(t, lists.AddTrick(ctx, reader.ID, readerList.ID, private.ID))
	readerEntry := must.OK(lists.Entries(ctx, reader.ID, readerList.ID))(t)[0]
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
	log(reader.ID, private.ID, 4)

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
	assert.Len(t, must.OK(s.ListLinks(ctx, author.ID, target.ID))(t), 1)
	assert.Empty(t, must.OK(s.ListLinks(ctx, publisher.ID, target.ID))(t))
	assert.Empty(t, must.OK(s.ListReferences(ctx, author.ID, target.ID))(t))
	refs := must.OK(s.ListReferences(ctx, reader.ID, related.ID))(t)
	require.Len(t, refs, 2)
	assert.ElementsMatch(t, []pgtype.UUID{incoming.ID, duplicate.ID}, []pgtype.UUID{refs[0].ID, refs[1].ID})
	for _, ref := range refs {
		assert.Equal(t, target.ID, ref.Target.ID)
	}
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
			assert.Equal(t, readerLog.ID, got.ID)
			assert.Equal(t, reader.ID, got.UpdatedBy)
			assert.InDelta(t, 14, *numericToFloat64(got.SumValue), 0.001)
		}
	}
	var events int
	require.NoError(t, pool.QueryRow(ctx, "SELECT count(*) FROM trick_publications WHERE publisher_id = $1", author.ID).Scan(&events))
	assert.Zero(t, events, "using the existing trick does not consume a publication")

	require.NoError(t, q.DeleteUser(ctx, author.ID))
	assert.Len(t, must.OK(s.ListReferences(ctx, reader.ID, related.ID))(t), 2)
	remaining := must.OK(q.ListLiveLogsOfTricks(ctx, []pgtype.UUID{target.ID}))(t)
	require.Len(t, remaining, 1)
	assert.Equal(t, readerLog.ID, remaining[0].ID)
	readerEntries := must.OK(lists.Entries(ctx, reader.ID, readerList.ID))(t)
	require.Len(t, readerEntries, 1)
	assert.Equal(t, readerEntry.ID, readerEntries[0].ID)
	assert.Equal(t, target.ID, readerEntries[0].Trick.ID)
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

func TestUseCommunityRequiresKnownMatchingPropsWithoutTwoSiteswaps(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	s := NewTrickService(q, pool)
	createTestCommunity(t, q)
	author := createTestUser(t, q)
	target := must.OK(s.Create(ctx, author.ID, newTestUUID(t), TrickFields{
		Name: new("Cascade"), NumProps: new(int16(5)),
	}))(t)
	must.OK(s.Publish(ctx, author, target.ID, "Cascade", ""))(t)
	for _, pattern := range []string{"3", ""} {
		src := must.OK(s.Create(ctx, author.ID, newTestUUID(t), TrickFields{
			Name: new("Cascade"), Siteswap: pattern,
		}))(t)
		preview := must.OK(s.PreviewPublication(ctx, author, src.ID))(t)
		require.Len(t, preview.Matches, 1)
		assert.False(t, preview.Matches[0].CanUse)
		_, err := s.UseCommunity(ctx, author.ID, src.ID, target.ID)
		require.ErrorIs(t, err, ErrInvalidMerge)
		require.NoError(t, s.Delete(ctx, author.ID, src.ID))
	}
	src := must.OK(s.Create(ctx, author.ID, newTestUUID(t), TrickFields{
		Name: new("5 ball Cascade"), Siteswap: "5",
	}))(t)
	preview := must.OK(s.PreviewPublication(ctx, author, src.ID))(t)
	require.Len(t, preview.Matches, 1)
	assert.True(t, preview.Matches[0].CanUse)
	assert.Equal(t, target.ID, must.OK(s.UseCommunity(ctx, author.ID, src.ID, target.ID))(t).ID)
}

func TestModeratorMergeMovesPublicDataWithoutChangingTheTarget(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	s := NewTrickService(q, pool)
	lists := NewListService(q, pool)
	logs := NewPracticeLogService(q, pool)
	createTestCommunity(t, q)
	author, other, reader := createTestUser(t, q), createTestUser(t, q), createTestUser(t, q)
	moderator := createTestUser(t, q)
	moderator.Role = dbgen.UserRoleAdmin

	src := must.OK(s.Create(ctx, author.ID, newTestUUID(t), TrickFields{
		Siteswap: "441", Name: new("Variant name"),
	}))(t)
	const sourceLink = "https://example.test/source"
	sourceMedia := must.OK(s.AddLink(ctx, author.ID, src.ID, newTestUUID(t), dbgen.LinkKindSource, sourceLink, nil, nil))(t)
	src = must.OK(s.Publish(ctx, author, src.ID, "Variant name", "", sourceMedia.ID))(t)
	target := must.OK(s.Create(ctx, other.ID, newTestUUID(t), TrickFields{
		Siteswap: "441", Name: new("Correct name"),
	}))(t)
	target = must.OK(s.Publish(ctx, other, target.ID, "Correct name", "The established version."))(t)
	mismatch := must.OK(s.Create(ctx, other.ID, newTestUUID(t), TrickFields{
		Siteswap: "4", Name: new("Fountain"),
	}))(t)
	mismatch = must.OK(s.Publish(ctx, other, mismatch.ID, "Fountain", ""))(t)

	_, err := s.MergeCommunity(ctx, author, src.ID, target.ID)
	require.ErrorIs(t, err, ErrForbidden)
	_, err = s.MergeCommunity(ctx, moderator, src.ID, mismatch.ID)
	require.ErrorIs(t, err, ErrInvalidMerge)

	list := shareOnList(t, lists, reader.ID, src.ID, dbgen.ListVisibilityShared)
	require.NoError(t, lists.AddTrick(ctx, reader.ID, list.ID, target.ID))
	before := must.OK(lists.Entries(ctx, reader.ID, list.ID))(t)
	require.Len(t, before, 2)

	must.OK(s.SetNote(ctx, reader.ID, src.ID, new("Reader's source note"), nil))(t)
	must.OK(s.SetNote(ctx, reader.ID, target.ID, new("Reader's target note"), nil))(t)
	must.OK(s.SetNote(ctx, author.ID, src.ID, new("Author's note"), nil))(t)
	record := must.OK(logs.Create(ctx, reader.ID, CreateLogParams{
		ID: newTestUUID(t), TrickID: src.ID, Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation,
		Attempts: 1, MaxValue: new(19.0), PerformedAt: time.Now(),
	}))(t)
	must.OK(s.SetLibraryArchived(ctx, author.ID, src.ID, true))(t)

	_, err = s.PreviewCommunityMerge(ctx, author, src.ID, target.ID)
	require.ErrorIs(t, err, ErrForbidden)
	_, err = s.PreviewCommunityMerge(ctx, moderator, src.ID, mismatch.ID)
	require.ErrorIs(t, err, ErrInvalidMerge)
	preview := must.OK(s.PreviewCommunityMerge(ctx, moderator, src.ID, target.ID))(t)
	assert.Equal(t, src.ID, preview.Source.ID)
	assert.Equal(t, "441", preview.Source.Siteswap)
	assert.Equal(t, target.ID, preview.Target.ID)
	assert.Equal(t, "The established version.", preview.Target.Description.String)
	assert.Equal(t, dbgen.CountCommunityMergeImpactRow{
		Links: 1, ListEntries: 1, CombinedListEntries: 1, PracticeRecords: 1,
	}, preview.Impact)
	assert.Equal(t, src.ID, must.OK(s.GetDetail(ctx, pgtype.UUID{}, src.ID))(t).ID)

	kept := must.OK(s.MergeCommunity(ctx, moderator, src.ID, target.ID))(t)
	assert.Equal(t, target, kept)
	assert.Equal(t, target, must.OK(s.MergeCommunity(ctx, moderator, src.ID, target.ID))(t))
	assert.Equal(t, target.ID, must.OK(s.GetDetail(ctx, pgtype.UUID{}, src.ID))(t).ID)
	assert.Equal(t, "Reader's target note\n\nReader's source note", must.OK(s.GetNote(ctx, reader.ID, target.ID))(t).Note.String)
	assert.Equal(t, "Author's note", must.OK(s.GetNote(ctx, author.ID, target.ID))(t).Note.String)
	assert.False(t, must.OK(s.GetNote(ctx, moderator.ID, target.ID))(t).Note.Valid)
	assert.True(t, must.OK(s.LibraryEntry(ctx, author.ID, target.ID))(t).ArchivedAt.Valid)

	after := must.OK(lists.Entries(ctx, reader.ID, list.ID))(t)
	require.Len(t, after, 1)
	assert.Equal(t, before[1].ID, after[0].ID)
	moved := must.OK(q.GetLog(ctx, record.ID))(t)
	assert.Equal(t, reader.ID, moved.UserID)
	assert.Equal(t, target.ID, moved.TrickID)
	links := must.OK(s.ListLinks(ctx, pgtype.UUID{}, target.ID))(t)
	require.Len(t, links, 1)
	assert.Equal(t, sourceLink, links[0].Url)

	// An in-flight write that had already checked access cannot be left
	// attached to the retired trick after the merge transaction commits.
	now := requiredTimestamptz(time.Now())
	_, err = q.CreateLog(ctx, dbgen.CreateLogParams{
		ID: newTestUUID(t), TrickID: src.ID, UserID: reader.ID, CreatedBy: reader.ID,
		Grain: dbgen.GrainObservation, Metric: dbgen.MetricCatches, Attempts: 1,
		CreatedAt: now, PerformedAt: now,
	})
	require.ErrorIs(t, dbError("late practice log", err), ErrTrickMerged)
}
