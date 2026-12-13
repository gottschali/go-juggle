package service

import (
	"context"
	"testing"

	"github.com/gottschali/go-juggle/internal/must"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestModeratorCanEditCommunityMetadata(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	s := NewTrickService(q, pool)
	community := createTestCommunity(t, q)
	author := createTestUser(t, q)
	admin := makeAdmin(t, q, createTestUser(t, q))
	reader := createTestUser(t, q)
	private := must.OK(s.Create(ctx, author.ID, newTestUUID(t), named("Shower")))(t)
	published := must.OK(s.Publish(ctx, author, private.ID, "Shower", ""))(t)

	fields := TrickFields{Name: new("high shower"), Siteswap: "51", Description: new("A higher arc.")}
	_, err := s.UpdateAs(ctx, author, published.ID, fields)
	require.ErrorIs(t, err, ErrForbidden)
	edited := must.OK(s.UpdateAs(ctx, admin, published.ID, fields))(t)
	assert.Equal(t, "High shower", edited.Name.String)
	assert.Equal(t, "A higher arc.", edited.Description.String)
	assert.Equal(t, int16(3), edited.NumProps.Int16)
	assert.Equal(t, community.ID, edited.UpdatedBy)
	assert.Equal(t, published.PublishedBy, edited.PublishedBy)
	assert.Equal(t, published.PublishedAt, edited.PublishedAt)

	must.OK(s.SetNote(ctx, reader.ID, published.ID, new("My practice note"), nil))(t)
	must.OK(s.SetLibraryArchived(ctx, reader.ID, published.ID, true))(t)
	fields.Siteswap = "441"
	corrected := must.OK(s.UpdateAs(ctx, admin, published.ID, fields))(t)
	assert.Equal(t, published.ID, corrected.ID)
	assert.NotEqual(t, edited.SiteswapID, corrected.SiteswapID)
	assert.Equal(t, edited.NumProps, corrected.NumProps)
	note := must.OK(s.GetNote(ctx, reader.ID, corrected.ID))(t)
	assert.Equal(t, "My practice note", note.Note.String)

	changedProps := fields
	changedProps.Siteswap = "4"
	_, err = s.UpdateAs(ctx, admin, published.ID, changedProps)
	require.ErrorIs(t, err, ErrCommunityPropsLocked)

	fields.Description = new("Keep the throws high.")
	edited = must.OK(s.UpdateAs(ctx, admin, published.ID, fields))(t)
	assert.Equal(t, "Keep the throws high.", edited.Description.String)

	fields.Name = new("3 ball shower")
	_, err = s.UpdateAs(ctx, admin, published.ID, fields)
	require.ErrorIs(t, err, ErrInvalidPublication)

	_, err = pool.Exec(ctx, "DELETE FROM users WHERE id = $1", admin.ID)
	require.NoError(t, err)
	assert.Equal(t, edited, must.OK(s.GetReadable(ctx, reader.ID, edited.ID))(t))
}

func TestModeratorCannotChangePropCountAfterCommunityUse(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	s := NewTrickService(q, pool)
	createTestCommunity(t, q)
	author := createTestUser(t, q)
	admin := makeAdmin(t, q, createTestUser(t, q))
	reader := createTestUser(t, q)
	private := must.OK(s.Create(ctx, author.ID, newTestUUID(t), TrickFields{Name: new("Shower"), NumProps: new(int16(3))}))(t)
	published := must.OK(s.Publish(ctx, author, private.ID, "Shower", ""))(t)

	other := must.OK(s.Create(ctx, author.ID, newTestUUID(t), named("Private trick")))(t)
	_, err := s.UpdateAs(ctx, admin, other.ID, named("Changed private trick"))
	require.ErrorIs(t, err, ErrNotFound)
	must.OK(s.SetNote(ctx, reader.ID, published.ID, new("Practice both directions"), nil))(t)
	_, err = s.UpdateAs(ctx, admin, published.ID, TrickFields{Name: new("Shower"), NumProps: new(int16(4))})
	require.ErrorIs(t, err, ErrCommunityPropsLocked)
}
