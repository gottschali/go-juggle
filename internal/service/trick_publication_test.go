package service

import (
	"context"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/limits"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func createTestCommunity(t *testing.T, q *dbgen.Queries) dbgen.User {
	t.Helper()
	return must.OK(q.CreateUser(context.Background(), dbgen.CreateUserParams{
		ID: newTestUUID(t), Username: "system", IsSystem: true,
		Email: pgtype.Text{String: SystemAccountEmail, Valid: true},
	}))(t)
}

func TestPublishTrickPreservesPersonalDataAndSurvivesAuthorDeletion(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	s := NewTrickService(q, pool)
	system := createTestCommunity(t, q)
	author, reader := createTestUser(t, q), createTestUser(t, q)
	tags := NewTagService(q)
	goals := NewGoalService(q)
	trick := must.OK(s.Create(ctx, author.ID, newTestUUID(t), TrickFields{
		Name: new("cascade"), Siteswap: "3",
	}))(t)
	related := must.OK(s.Create(ctx, reader.ID, newTestUUID(t), named("Other")))(t)
	must.OK(s.Publish(ctx, reader, related.ID, "Other", ""))(t)
	link := must.OK(s.AddLink(ctx, author.ID, trick.ID, newTestUUID(t), dbgen.LinkKindSource, "https://example.com/cascade", nil, nil))(t)
	ref := must.OK(s.AddReference(ctx, author.ID, trick.ID, newTestUUID(t), related.ID, dbgen.RefKindRelated))(t)
	tag := must.OK(tags.Create(ctx, author.ID, newTestUUID(t), "warmup", nil))(t)
	require.NoError(t, tags.AssignToTrick(ctx, trick.ID, tag.ID, author.ID))
	must.OK(s.SetNote(ctx, author.ID, trick.ID, new("Keep it low"), nil))(t)
	goal := must.OK(goals.Create(ctx, author.ID, CreateGoalParams{ID: newTestUUID(t), TrickID: trick.ID, Description: new("Practice both hands")}))(t)
	value := 5.0
	log := must.OK(NewPracticeLogService(q, pool).Create(ctx, author.ID, CreateLogParams{
		ID: newTestUUID(t), TrickID: trick.ID, Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation,
		Attempts: 1, SumValue: &value, MaxValue: &value, MinValue: &value, PerformedAt: time.Now(),
	}))(t)

	_, err := s.Publish(ctx, reader, trick.ID, "Cascade", "")
	require.ErrorIs(t, err, ErrNotFound)
	preview := must.OK(s.PreviewPublication(ctx, author, trick.ID))(t)
	assert.Empty(t, preview.Matches)
	assert.Equal(t, "Cascade", preview.Name)

	published := must.OK(s.Publish(ctx, author, trick.ID, " cascade! ", "", link.ID))(t)
	assert.Equal(t, trick.ID, published.ID)
	assert.Equal(t, system.ID, published.OwnerID)
	assert.Equal(t, system.ID, published.CreatedBy)
	assert.Equal(t, author.ID, published.PublishedBy)
	assert.True(t, published.PublishedAt.Valid)
	assert.Equal(t, "Cascade", published.Name.String)
	assert.EqualValues(t, 3, published.NumProps.Int16)
	view := must.OK(s.View(ctx, published))(t)
	assert.Equal(t, author.Username, view.Publisher)

	_, err = s.Rename(ctx, author.ID, trick.ID, "Renamed")
	require.ErrorIs(t, err, ErrForbidden)
	require.ErrorIs(t, s.Delete(ctx, author.ID, trick.ID), ErrForbidden)
	must.OK(s.GetReadable(ctx, pgtype.UUID{}, trick.ID))(t)
	library := must.OK(s.Library(ctx, author.ID))(t)
	require.Len(t, library, 1)
	assert.Equal(t, trick.ID, library[0].ID)
	assert.Equal(t, "Keep it low", must.OK(s.GetNote(ctx, author.ID, trick.ID))(t).Note.String)
	assert.False(t, must.OK(s.GetNote(ctx, reader.ID, trick.ID))(t).Note.Valid)
	personalGoals := must.OK(goals.ListByTrick(ctx, author.ID, trick.ID))(t)
	require.Len(t, personalGoals, 1)
	assert.Equal(t, goal.ID, personalGoals[0].ID)
	logs := must.OK(q.ListLiveLogsOfTricks(ctx, []pgtype.UUID{trick.ID}))(t)
	require.Len(t, logs, 1)
	assert.Equal(t, log.ID, logs[0].ID)
	assert.Len(t, must.OK(tags.ListForTrick(ctx, trick.ID, author.ID))(t), 1)
	assert.Empty(t, must.OK(tags.ListForTrick(ctx, trick.ID, reader.ID))(t))

	_, err = pool.Exec(ctx, "DELETE FROM users WHERE id = $1", author.ID)
	require.NoError(t, err)
	survivor := must.OK(s.GetReadable(ctx, pgtype.UUID{}, trick.ID))(t)
	assert.False(t, survivor.PublishedBy.Valid)
	assert.Equal(t, system.ID, survivor.OwnerID)
	assert.Equal(t, system.ID, must.OK(q.GetTrickLink(ctx, link.ID))(t).CreatedBy)
	assert.Equal(t, system.ID, must.OK(q.GetTrickReference(ctx, ref.ID))(t).CreatedBy)
}

func TestPublishTrickValidatesNamesAndVariations(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	s := NewTrickService(q, pool)
	createTestCommunity(t, q)
	author := createTestUser(t, q)
	guest, _, err := NewAuthService(q).CreateGuest(ctx)
	require.NoError(t, err)
	guestTrick := must.OK(s.Create(ctx, guest.ID, newTestUUID(t), named("Guest trick")))(t)
	_, err = s.Publish(ctx, guest, guestTrick.ID, "Guest trick", "")
	require.ErrorIs(t, err, ErrGuestNotAllowed)

	bare := must.OK(s.Create(ctx, author.ID, newTestUUID(t), TrickFields{
		Name: new("3 ball 441"), Siteswap: "441",
	}))(t)
	assert.Empty(t, must.OK(s.PreviewPublication(ctx, author, bare.ID))(t).Name)
	published := must.OK(s.Publish(ctx, author, bare.ID, "3 ball 441", ""))(t)
	assert.False(t, published.Name.Valid)

	variation := must.OK(s.Create(ctx, author.ID, newTestUUID(t), TrickFields{
		Name: new("Shower"), Siteswap: "144",
	}))(t)
	preview := must.OK(s.PreviewPublication(ctx, author, variation.ID))(t)
	require.Len(t, preview.Matches, 1)
	assert.Equal(t, bare.ID, preview.Matches[0].ID)
	for _, name := range []string{"Shower", "3 ball Shower", "SHOWER", "Shower (copy 2)", "https://example.test"} {
		_, err := s.Publish(ctx, author, variation.ID, name, "")
		require.ErrorIs(t, err, ErrInvalidPublication, name)
	}
	must.OK(s.Publish(ctx, author, variation.ID, "Shower", "A named variation."))(t)
	conflict := must.OK(s.Create(ctx, author.ID, newTestUUID(t), TrickFields{
		Name: new("Another name"), Siteswap: "441",
	}))(t)
	_, err = s.Publish(ctx, author, conflict.ID, "shower", "Same prop count.")
	require.ErrorIs(t, err, ErrCommunityNameTaken)

	differentProps := must.OK(s.Create(ctx, author.ID, newTestUUID(t), TrickFields{
		Name: new("Four props"), Siteswap: "4",
	}))(t)
	must.OK(s.Publish(ctx, author, differentProps.ID, "Shower", ""))(t)
	var events int
	require.NoError(t, pool.QueryRow(ctx, "SELECT count(*) FROM trick_publications WHERE publisher_id = $1", author.ID).Scan(&events))
	assert.Equal(t, 3, events, "only successful publications consume slots")
}

func TestPublishTrickNamedBySiteswapTakesThatSiteswap(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	s := NewTrickService(q, pool)
	createTestCommunity(t, q)
	author := createTestUser(t, q)
	// Saved while the siteswap lookup failed: a pattern name, no siteswap.
	trick := must.OK(s.Create(ctx, author.ID, newTestUUID(t), named("752574")))(t)
	require.False(t, trick.SiteswapID.Valid)
	assert.Empty(t, must.OK(s.PreviewPublication(ctx, author, trick.ID))(t).Name)

	published := must.OK(s.Publish(ctx, author, trick.ID, "752574", ""))(t)
	assert.False(t, published.Name.Valid)
	assert.Equal(t, "747525", must.OK(q.GetSiteswap(ctx, published.SiteswapID))(t).Notation)
}

func TestPublishTrickSerializesTheRollingAccountLimit(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	s := NewTrickService(q, pool)
	createTestCommunity(t, q)
	author := createTestUser(t, q)
	for range limits.PublicationsPerAccount - 1 {
		require.NoError(t, q.RecordTrickPublication(ctx, dbgen.RecordTrickPublicationParams{
			ID: newTestUUID(t), PublisherID: author.ID, PublishedAt: requiredTimestamptz(time.Now().Add(-time.Hour)),
		}))
	}
	first := must.OK(s.Create(ctx, author.ID, newTestUUID(t), named("First")))(t)
	second := must.OK(s.Create(ctx, author.ID, newTestUUID(t), named("Second")))(t)
	results := make(chan error, 2)
	for _, trick := range []dbgen.Trick{first, second} {
		go func() {
			_, err := s.Publish(ctx, author, trick.ID, trick.Name.String, "")
			results <- err
		}()
	}
	var blocked int
	for range 2 {
		if err := <-results; err != nil {
			var rate limits.RateError
			require.ErrorAs(t, err, &rate)
			assert.Positive(t, rate.RetryAfter)
			blocked++
		}
	}
	assert.Equal(t, 1, blocked)

	_, err := pool.Exec(ctx, "UPDATE trick_publications SET published_at = now() - interval '25 hours' WHERE publisher_id = $1", author.ID)
	require.NoError(t, err)
	remaining := must.OK(q.ListTricksByOwner(ctx, author.ID))(t)
	require.Len(t, remaining, 1)
	must.OK(s.Publish(ctx, author, remaining[0].ID, remaining[0].Name.String, ""))(t)
}

func TestCommunityVideoPrivacy(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	s := NewTrickService(q, pool)
	createTestCommunity(t, q)
	author, reader := createTestUser(t, q), createTestUser(t, q)
	trick := must.OK(s.Create(ctx, author.ID, newTestUUID(t), named("Demo")))(t)
	add := func(user dbgen.User, url string) dbgen.TrickLink {
		return must.OK(s.AddLink(ctx, user.ID, trick.ID, newTestUUID(t), dbgen.LinkKindMedia, url, new("Demo clip"), new(int32(85))))(t)
	}
	private := add(author, "https://youtube.com/shorts/abcdefghijk")
	public := add(author, "https://example.org/demo.mp4")
	_, err := s.AddLink(ctx, author.ID, trick.ID, newTestUUID(t), dbgen.LinkKindMedia, "https://youtu.be/abcdefghijk?t=5", nil, nil)
	require.ErrorIs(t, err, ErrLinkExists)
	must.OK(s.Publish(ctx, author, trick.ID, "Demo", "", public.ID))(t)
	assert.Len(t, must.OK(s.ListLinks(ctx, author.ID, trick.ID))(t), 2)
	visible := must.OK(s.ListLinks(ctx, reader.ID, trick.ID))(t)
	require.Len(t, visible, 1)
	assert.True(t, visible[0].IsPublic)
	assert.Equal(t, public.Url, visible[0].Url)
	assert.Equal(t, public.Label, visible[0].Label)
	assert.Equal(t, public.StartSeconds, visible[0].StartSeconds)
	require.ErrorIs(t, s.RemoveLink(ctx, reader.ID, trick.ID, private.ID), ErrNotFound)
	_, err = s.SetLinkStart(ctx, reader.ID, trick.ID, private.ID, nil)
	require.ErrorIs(t, err, ErrNotFound)
	own := add(reader, private.Url)
	must.OK(s.SetLinkStart(ctx, reader.ID, trick.ID, own.ID, nil))(t)
	require.NoError(t, s.RemoveLink(ctx, reader.ID, trick.ID, own.ID))
	fork := must.OK(s.Fork(ctx, reader.ID, trick.ID, newTestUUID(t)))(t)
	copied := must.OK(s.ListLinks(ctx, reader.ID, fork.ID))(t)
	require.Len(t, copied, 1)
	assert.Equal(t, public.Url, copied[0].Url)
	require.NoError(t, s.RemoveLink(ctx, author.ID, trick.ID, private.ID))
}
