package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"

	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

// Every service keeping data that hangs off a trick checks the trick
// itself, rather than trusting its caller to have: another user's private
// trick is ErrNotFound, one's own goes through.
func TestTrickData_RefusesAnUnreadableTrick(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	owner := createTestUser(t, q)
	other := createTestUser(t, q)

	tricks := NewTrickService(q, pool)
	own, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("own"))
	require.NoError(t, err, "create trick")
	private, err := tricks.Create(ctx, other.ID, newTestUUID(t), named("someone else's"))
	require.NoError(t, err, "create other's trick")
	tag, err := NewTagService(q).Create(ctx, owner.ID, newTestUUID(t), "warmup", nil)
	require.NoError(t, err, "create tag")

	goals := NewGoalService(q)
	rates := NewRateService(q)
	stats := NewStatsService(q)
	tags := NewTagService(q)
	lists := NewListService(q, pool)
	description := "Twenty in a row"
	for name, call := range map[string]func(trickID pgtype.UUID) error{
		"GoalService.Create": func(id pgtype.UUID) error {
			_, err := goals.Create(ctx, owner.ID, CreateGoalParams{ID: newTestUUID(t), TrickID: id, Description: &description})
			return err
		},
		"RateService.Get": func(id pgtype.UUID) error {
			_, err := rates.Get(ctx, owner.ID, id)
			return err
		},
		"RateService.Set": func(id pgtype.UUID) error {
			_, err := rates.Set(ctx, owner.ID, id, 120)
			return err
		},
		"RateService.Clear": func(id pgtype.UUID) error {
			_, err := rates.Clear(ctx, owner.ID, id)
			return err
		},
		"StatsService.Snooze": func(id pgtype.UUID) error {
			_, err := stats.Snooze(ctx, owner.ID, id)
			return err
		},
		"StatsService.TrickStats": func(id pgtype.UUID) error {
			_, err := stats.TrickStats(ctx, owner.ID, id)
			return err
		},
		"TagService.ListForTrick": func(id pgtype.UUID) error {
			_, err := tags.ListForTrick(ctx, id, owner.ID)
			return err
		},
		"TagService.AssignToTrick": func(id pgtype.UUID) error {
			return tags.AssignToTrick(ctx, id, tag.ID, owner.ID)
		},
		"TagService.RemoveFromTrick": func(id pgtype.UUID) error {
			return tags.RemoveFromTrick(ctx, id, tag.ID, owner.ID)
		},
		"ListService.Containing": func(id pgtype.UUID) error {
			_, err := lists.Containing(ctx, owner.ID, id)
			return err
		},
	} {
		t.Run(name, func(t *testing.T) {
			err := call(private.ID)
			require.ErrorIs(t, err, ErrNotFound)
			require.NoError(t, call(own.ID))
		})
	}
}

// A trick takes the user's own tags and the fixed ones, not another
// user's.
func TestTagService_AssignOnlyUsableTags(t *testing.T) {
	q, pool := newTestDB(t)
	tags := NewTagService(q)
	ctx := context.Background()
	owner := createTestUser(t, q)
	other := createTestUser(t, q)

	trick, err := NewTrickService(q, pool).Create(ctx, owner.ID, newTestUUID(t), named("tagged"))
	require.NoError(t, err, "create trick")
	theirs, err := tags.Create(ctx, other.ID, newTestUUID(t), "their secret", nil)
	require.NoError(t, err, "create other's tag")
	fixed, err := q.CreateTag(ctx, dbgen.CreateTagParams{
		ID: newTestUUID(t), Name: "fixed", IsFixed: true,
		CreatedAt: pgtype.Timestamptz{Time: time.Now(), Valid: true}, CreatedBy: owner.ID,
	})
	require.NoError(t, err, "create fixed tag")

	err = tags.AssignToTrick(ctx, trick.ID, theirs.ID, owner.ID)
	require.ErrorIs(t, err, ErrForbidden)
	err = tags.AssignToTrick(ctx, trick.ID, newTestUUID(t), owner.ID)
	require.ErrorIs(t, err, ErrNotFound)
	require.NoError(t, tags.AssignToTrick(ctx, trick.ID, fixed.ID, owner.ID))
	onTrick, err := tags.ListForTrick(ctx, trick.ID, owner.ID)
	require.NoError(t, err)
	assert.Len(t, onTrick, 1, "ListForTrick = %v, %v; want only the fixed tag", onTrick, err)
	assert.Equal(t, fixed.ID, onTrick[0].ID, "ListForTrick = %v, %v; want only the fixed tag", onTrick, err)
}
