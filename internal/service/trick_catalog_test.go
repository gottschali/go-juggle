package service

import (
	"context"
	"testing"

	"github.com/gottschali/go-juggle/internal/must"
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
	next := must.OK(s.CommunityCatalog(ctx, guest.ID, CommunityCatalogParams{Limit: 2, Offset: 1}))(t)
	require.Len(t, next, 1)
	assert.Equal(t, quiet.ID, next[0].Trick.ID)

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
