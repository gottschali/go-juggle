package service

import (
	"context"
	"errors"
	"testing"
	"time"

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
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	private, err := tricks.Create(ctx, other.ID, newTestUUID(t), named("someone else's"))
	if err != nil {
		t.Fatalf("create other's trick: %v", err)
	}
	tag, err := NewTagService(q).Create(ctx, owner.ID, newTestUUID(t), "warmup", nil)
	if err != nil {
		t.Fatalf("create tag: %v", err)
	}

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
			if err := call(private.ID); !errors.Is(err, ErrNotFound) {
				t.Errorf("on another user's private trick = %v, want ErrNotFound", err)
			}
			if err := call(own.ID); err != nil {
				t.Errorf("on one's own trick = %v, want no error", err)
			}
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
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	theirs, err := tags.Create(ctx, other.ID, newTestUUID(t), "their secret", nil)
	if err != nil {
		t.Fatalf("create other's tag: %v", err)
	}
	fixed, err := q.CreateTag(ctx, dbgen.CreateTagParams{
		ID: newTestUUID(t), Name: "fixed", IsFixed: true,
		CreatedAt: pgtype.Timestamptz{Time: time.Now(), Valid: true}, CreatedBy: owner.ID,
	})
	if err != nil {
		t.Fatalf("create fixed tag: %v", err)
	}

	if err := tags.AssignToTrick(ctx, trick.ID, theirs.ID, owner.ID); !errors.Is(err, ErrForbidden) {
		t.Errorf("AssignToTrick of another user's tag = %v, want ErrForbidden", err)
	}
	if err := tags.AssignToTrick(ctx, trick.ID, newTestUUID(t), owner.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("AssignToTrick of an unknown tag = %v, want ErrNotFound", err)
	}
	if err := tags.AssignToTrick(ctx, trick.ID, fixed.ID, owner.ID); err != nil {
		t.Errorf("AssignToTrick of a fixed tag = %v, want no error", err)
	}
	onTrick, err := tags.ListForTrick(ctx, trick.ID, owner.ID)
	if err != nil || len(onTrick) != 1 || onTrick[0].ID != fixed.ID {
		t.Errorf("ListForTrick = %v, %v; want only the fixed tag", onTrick, err)
	}
}
