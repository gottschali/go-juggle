package service

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestTagService_OwnershipEnforced(t *testing.T) {
	q := newTestQueries(t)
	tags := NewTagService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	other := createTestUser(t, q)

	tag, err := tags.Create(ctx, owner.ID, newTestUUID(t), "warmup", nil)
	require.NoError(t, err, "Create")

	_, err = tags.Update(ctx, other.ID, tag.ID, TagPatch{Name: new("hijacked")})
	require.ErrorIs(t, err, ErrForbidden)
	err = tags.Delete(ctx, other.ID, tag.ID)
	require.ErrorIs(t, err, ErrForbidden)

	unknown := newTestUUID(t)
	_, err = tags.Update(ctx, owner.ID, unknown, TagPatch{Name: new("whatever")})
	require.ErrorIs(t, err, ErrNotFound)

	// The owner's own writes should still succeed after the rejected ones.
	newName := "reverse-warmup"
	renamed, err := tags.Update(ctx, owner.ID, tag.ID, TagPatch{Name: &newName})
	require.NoError(t, err, "Rename by the owner")
	assert.Equal(t, newName, renamed.Name)
	require.NoError(t, tags.Delete(ctx, owner.ID, tag.ID), "Delete by the owner")

	list := must.OK(tags.ListForOwner(ctx, owner.ID))(t, "ListForOwner")
	for _, tg := range list {
		assert.NotEqual(t, tag.ID, tg.ID, "deleted tag still appears in ListForOwner")
	}
}

func TestTagService_AssignAfterRemove(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	tags := NewTagService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("back-cross"))
	require.NoError(t, err, "create trick")
	tag, err := tags.Create(ctx, owner.ID, newTestUUID(t), "warmup", nil)
	require.NoError(t, err, "create tag")

	require.NoError(t, tags.AssignToTrick(ctx, trick.ID, tag.ID, owner.ID), "first AssignToTrick")
	assigned, err := tags.ListForTrick(ctx, trick.ID, owner.ID)
	require.NoError(t, err, "ListForTrick")
	require.Len(t, assigned, 1, "ListForTrick after assign = %+v, want [%v]", assigned, tag.ID)
	require.Equal(t, tag.ID, assigned[0].ID)

	require.NoError(t, tags.RemoveFromTrick(ctx, trick.ID, tag.ID, owner.ID), "RemoveFromTrick")
	assigned = must.OK(tags.ListForTrick(ctx, trick.ID, owner.ID))(t, "ListForTrick after remove")
	require.Empty(t, assigned)

	// Re-assigning after removal must succeed (insert of a fresh row,
	// or upsert if the delete raced), not error as though the tag were
	// already assigned.
	require.NoError(t, tags.AssignToTrick(ctx, trick.ID, tag.ID, owner.ID), "re-AssignToTrick after remove")
	assigned = must.OK(tags.ListForTrick(ctx, trick.ID, owner.ID))(t, "ListForTrick after re-assign")
	require.Len(t, assigned, 1, "ListForTrick after re-assign = %+v, want [%v]", assigned, tag.ID)
	require.Equal(t, tag.ID, assigned[0].ID)
}

func TestTagService_ListForOwnerIncludesFixedTags(t *testing.T) {
	q := newTestQueries(t)
	tags := NewTagService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	personal, err := tags.Create(ctx, owner.ID, newTestUUID(t), "personal", nil)
	require.NoError(t, err, "create personal tag")

	list := must.OK(tags.ListForOwner(ctx, owner.ID))(t, "ListForOwner")
	var found bool
	for _, tg := range list {
		if tg.ID == personal.ID {
			found = true
		}
	}
	assert.True(t, found, "ListForOwner did not include the owner's own tag: %+v", list)
}

func TestTagService_Assignments(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	tags := NewTagService(q)
	ctx := context.Background()
	owner := createTestUser(t, q)
	other := createTestUser(t, q)

	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("cascade"))
	require.NoError(t, err, "create trick")
	kept, err := tags.Create(ctx, owner.ID, newTestUUID(t), "kept", nil)
	require.NoError(t, err, "create tag")
	deleted, err := tags.Create(ctx, owner.ID, newTestUUID(t), "deleted", nil)
	require.NoError(t, err, "create tag")
	for _, tag := range []pgtype.UUID{kept.ID, deleted.ID} {
		require.NoError(t, tags.AssignToTrick(ctx, trick.ID, tag, owner.ID), "assign")
	}
	require.NoError(t, tags.Delete(ctx, owner.ID, deleted.ID), "delete tag")

	rows := must.OK(tags.Assignments(ctx, owner.ID))(t, "Assignments")
	assert.Len(t, rows, 1)
	assert.Equal(t, trick.ID, rows[0].TrickID)
	assert.Equal(t, kept.ID, rows[0].TagID)
	rows, _ = tags.Assignments(ctx, other.ID)
	assert.Empty(t, rows)
}

func TestCheckTagColor(t *testing.T) {
	for _, color := range []string{"blue", "grape", "indigo"} {
		require.NoError(t, checkTagColor(color))
	}
	for _, color := range []string{"", "b", "#ff0000", "Blue", "var(--x)", "averyverylongcolorname"} {
		err := checkTagColor(color)
		require.ErrorIs(t, err, ErrInvalidTagColor, "checkTagColor(%q) = %v, want ErrInvalidTagColor", color, err)
	}
}

func TestTagService_Color(t *testing.T) {
	q := newTestQueries(t)
	tags := NewTagService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)

	tag, err := tags.Create(ctx, owner.ID, newTestUUID(t), "colored", new("grape"))
	require.NoError(t, err, "Create")
	assert.Equal(t, "grape", tag.Color.String)

	// A patch that says nothing about the color keeps it.
	renamed, err := tags.Update(ctx, owner.ID, tag.ID, TagPatch{Name: new("still-colored")})
	require.NoError(t, err, "Update")
	assert.Equal(t, "grape", renamed.Color.String)

	// An empty color clears it back to the derived one.
	cleared, err := tags.Update(ctx, owner.ID, tag.ID, TagPatch{Color: new("")})
	require.NoError(t, err, "Update clearing the color")
	assert.False(t, cleared.Color.Valid, "cleared color = %q, want none", cleared.Color.String)

	_, err = tags.Create(ctx, owner.ID, newTestUUID(t), "bad", new("#ff0000"))
	require.ErrorIs(t, err, ErrInvalidTagColor)
}
