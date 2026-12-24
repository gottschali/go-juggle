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

func TestCommunityCatalogAndLibrary(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	s := NewTrickService(q, pool)
	createTestCommunity(t, q)
	author := createTestUser(t, q)
	guest, _, err := NewAuthService(q).CreateGuest(ctx)
	require.NoError(t, err)
	quiet := must.OK(s.Create(ctx, author.ID, newTestUUID(t), named("Cascade")))(t)
	popular := must.OK(s.Create(ctx, author.ID, newTestUUID(t), TrickFields{
		Name: new("Shower"), Siteswap: "51", Difficulty: new(int16(4)),
	}))(t)
	private := must.OK(s.Create(ctx, author.ID, newTestUUID(t), named("Secret")))(t)
	must.OK(s.Publish(ctx, author, quiet.ID, "Cascade", ""))(t)
	must.OK(s.Publish(ctx, author, popular.ID, "Shower", ""))(t)
	require.ErrorIs(t, s.AddCommunityTrick(ctx, guest.ID, private.ID), ErrNotFound)
	require.NoError(t, s.AddCommunityTrick(ctx, guest.ID, popular.ID))
	first := must.OK(s.SetLibraryArchived(ctx, guest.ID, popular.ID, true))(t)

	page := must.OK(s.CommunityCatalog(ctx, guest.ID, CommunityCatalogParams{Limit: 1}))(t)
	require.Len(t, page, 1)
	assert.Equal(t, popular.ID, page[0].Trick.ID)
	assert.True(t, page[0].Archived)
	assert.True(t, page[0].InLibrary)
	assert.Equal(t, int64(2), page[0].Total, "the total counts past the page")
	next := must.OK(s.CommunityCatalog(ctx, guest.ID, CommunityCatalogParams{Limit: 2, Offset: 1}))(t)
	require.Len(t, next, 1)
	assert.Equal(t, quiet.ID, next[0].Trick.ID)
	byName := must.OK(s.CommunityCatalog(ctx, guest.ID, CommunityCatalogParams{SortBy: "name", Limit: 2}))(t)
	assert.Equal(t, []pgtype.UUID{quiet.ID, popular.ID}, []pgtype.UUID{byName[0].Trick.ID, byName[1].Trick.ID})
	byDifficulty := must.OK(s.CommunityCatalog(ctx, guest.ID, CommunityCatalogParams{SortBy: "difficulty", Descending: true, Limit: 1}))(t)
	assert.Equal(t, popular.ID, byDifficulty[0].Trick.ID, "a trick without a difficulty sorts after one with")
	leastPopular := must.OK(s.CommunityCatalog(ctx, guest.ID, CommunityCatalogParams{SortBy: "popularity", Limit: 1}))(t)
	assert.Equal(t, quiet.ID, leastPopular[0].Trick.ID)

	filtered := must.OK(s.CommunityCatalog(ctx, guest.ID, CommunityCatalogParams{Search: "51", Props: []int16{3, 5}, MinDifficulty: 4, MaxDifficulty: 4, Limit: 10}))(t)
	require.Len(t, filtered, 1)
	assert.Equal(t, popular.ID, filtered[0].Trick.ID)
	assert.Empty(t, must.OK(s.CommunityCatalog(ctx, guest.ID, CommunityCatalogParams{Search: "Secret", Limit: 10}))(t))

	require.NoError(t, s.AddCommunityTrick(ctx, guest.ID, popular.ID))
	entry := must.OK(s.LibraryEntry(ctx, guest.ID, popular.ID))(t)
	assert.Equal(t, first.AddedAt, entry.AddedAt)
	assert.False(t, entry.ArchivedAt.Valid)
	_, err = s.WithdrawPublication(ctx, author.ID, popular.ID)
	require.ErrorIs(t, err, ErrCommunityInUse)
}

func TestWeeklyTrick(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	s := NewTrickService(q, pool)
	createTestCommunity(t, q)
	author := createTestUser(t, q)
	now := time.Now()
	_, err := s.WeeklyTrick(ctx, author.ID, now)
	require.ErrorIs(t, err, ErrNotFound)

	nameOnly := must.OK(s.Create(ctx, author.ID, newTestUUID(t), named("Cascade")))(t)
	shower := must.OK(s.Create(ctx, author.ID, newTestUUID(t), TrickFields{Siteswap: "51"}))(t)
	box := must.OK(s.Create(ctx, author.ID, newTestUUID(t), TrickFields{Siteswap: "(4,2x)*"}))(t)
	named := must.OK(s.Create(ctx, author.ID, newTestUUID(t), TrickFields{Name: new("Charley"), Siteswap: "3"}))(t)
	animated := must.OK(s.Create(ctx, author.ID, newTestUUID(t), TrickFields{Siteswap: "441"}))(t)
	animated = must.OK(s.SetAnimation(ctx, author.ID, animated.ID, &TrickAnimation{Preset: new("millsmess")}))(t)
	for _, trick := range []dbgen.Trick{nameOnly, shower, box, named, animated} {
		must.OK(s.Publish(ctx, author, trick.ID, trick.Name.String, ""))(t)
	}
	_, err = s.WeeklyTrick(ctx, author.ID, now)
	require.ErrorIs(t, err, ErrNotFound, "a trick published this week waits for the next")

	picked := map[pgtype.UUID]bool{}
	for week := range 4 {
		start := weekStart(now).AddDate(0, 0, 7*(week+1))
		pick := must.OK(s.WeeklyTrick(ctx, author.ID, start))(t)
		last := must.OK(s.WeeklyTrick(ctx, author.ID, start.Add(7*24*time.Hour-time.Second)))(t)
		assert.Equal(t, pick.Trick.ID, last.Trick.ID, "the same trick all week")
		assert.NotContains(t, []pgtype.UUID{nameOnly.ID, named.ID, animated.ID}, pick.Trick.ID,
			"only an unnamed siteswap without an animation of its own is picked")
		picked[pick.Trick.ID] = true
	}
	assert.Len(t, picked, 2, "with two candidates, the pick alternates week by week")
}
