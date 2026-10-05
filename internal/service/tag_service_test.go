package service

import (
	"context"
	"errors"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"
)

func TestTagService_OwnershipEnforced(t *testing.T) {
	q := newTestQueries(t)
	tags := NewTagService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	other := createTestUser(t, q)

	tag, err := tags.Create(ctx, owner.ID, newTestUUID(t), uniqueName(t, "warmup"))
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	if _, err := tags.Rename(ctx, other.ID, tag.ID, uniqueName(t, "hijacked")); !errors.Is(err, ErrForbidden) {
		t.Errorf("Rename by a non-owner = %v, want ErrForbidden", err)
	}
	if err := tags.Delete(ctx, other.ID, tag.ID); !errors.Is(err, ErrForbidden) {
		t.Errorf("Delete by a non-owner = %v, want ErrForbidden", err)
	}

	unknown := newTestUUID(t)
	if _, err := tags.Rename(ctx, owner.ID, unknown, uniqueName(t, "whatever")); !errors.Is(err, ErrNotFound) {
		t.Errorf("Rename of an unknown tag = %v, want ErrNotFound", err)
	}

	// The owner's own writes should still succeed after the rejected ones.
	newName := uniqueName(t, "reverse-warmup")
	renamed, err := tags.Rename(ctx, owner.ID, tag.ID, newName)
	if err != nil {
		t.Fatalf("Rename by the owner: %v", err)
	}
	if renamed.Name != newName {
		t.Errorf("Rename did not stick: got %q, want %q", renamed.Name, newName)
	}
	if err := tags.Delete(ctx, owner.ID, tag.ID); err != nil {
		t.Fatalf("Delete by the owner: %v", err)
	}

	list, err := tags.ListForOwner(ctx, owner.ID)
	if err != nil {
		t.Fatalf("ListForOwner: %v", err)
	}
	for _, tg := range list {
		if tg.ID == tag.ID {
			t.Error("deleted tag still appears in ListForOwner")
		}
	}
}

func TestTagService_AssignAfterRemove(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	tags := NewTagService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named(uniqueName(t, "back-cross")))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	tag, err := tags.Create(ctx, owner.ID, newTestUUID(t), uniqueName(t, "warmup"))
	if err != nil {
		t.Fatalf("create tag: %v", err)
	}

	if err := tags.AssignToTrick(ctx, trick.ID, tag.ID, owner.ID); err != nil {
		t.Fatalf("first AssignToTrick: %v", err)
	}
	assigned, err := tags.ListForTrick(ctx, trick.ID, owner.ID)
	if err != nil {
		t.Fatalf("ListForTrick: %v", err)
	}
	if len(assigned) != 1 || assigned[0].ID != tag.ID {
		t.Fatalf("ListForTrick after assign = %+v, want [%v]", assigned, tag.ID)
	}

	if err := tags.RemoveFromTrick(ctx, trick.ID, tag.ID, owner.ID); err != nil {
		t.Fatalf("RemoveFromTrick: %v", err)
	}
	assigned, err = tags.ListForTrick(ctx, trick.ID, owner.ID)
	if err != nil {
		t.Fatalf("ListForTrick after remove: %v", err)
	}
	if len(assigned) != 0 {
		t.Fatalf("ListForTrick after remove = %+v, want none", assigned)
	}

	// Re-assigning after removal must succeed (insert of a fresh row,
	// or upsert if the delete raced), not error as though the tag were
	// already assigned.
	if err := tags.AssignToTrick(ctx, trick.ID, tag.ID, owner.ID); err != nil {
		t.Fatalf("re-AssignToTrick after remove: %v", err)
	}
	assigned, err = tags.ListForTrick(ctx, trick.ID, owner.ID)
	if err != nil {
		t.Fatalf("ListForTrick after re-assign: %v", err)
	}
	if len(assigned) != 1 || assigned[0].ID != tag.ID {
		t.Fatalf("ListForTrick after re-assign = %+v, want [%v]", assigned, tag.ID)
	}
}

func TestTagService_ListForOwnerIncludesFixedTags(t *testing.T) {
	q := newTestQueries(t)
	tags := NewTagService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	personal, err := tags.Create(ctx, owner.ID, newTestUUID(t), "personal")
	if err != nil {
		t.Fatalf("create personal tag: %v", err)
	}

	list, err := tags.ListForOwner(ctx, owner.ID)
	if err != nil {
		t.Fatalf("ListForOwner: %v", err)
	}
	var found bool
	for _, tg := range list {
		if tg.ID == personal.ID {
			found = true
		}
	}
	if !found {
		t.Errorf("ListForOwner did not include the owner's own tag: %+v", list)
	}
}

func TestTagService_Assignments(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	tags := NewTagService(q)
	ctx := context.Background()
	owner := createTestUser(t, q)
	other := createTestUser(t, q)

	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named(uniqueName(t, "cascade")))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	kept, err := tags.Create(ctx, owner.ID, newTestUUID(t), uniqueName(t, "kept"))
	if err != nil {
		t.Fatalf("create tag: %v", err)
	}
	deleted, err := tags.Create(ctx, owner.ID, newTestUUID(t), uniqueName(t, "deleted"))
	if err != nil {
		t.Fatalf("create tag: %v", err)
	}
	for _, tag := range []pgtype.UUID{kept.ID, deleted.ID} {
		if err := tags.AssignToTrick(ctx, trick.ID, tag, owner.ID); err != nil {
			t.Fatalf("assign: %v", err)
		}
	}
	if err := tags.Delete(ctx, owner.ID, deleted.ID); err != nil {
		t.Fatalf("delete tag: %v", err)
	}

	rows, err := tags.Assignments(ctx, owner.ID)
	if err != nil {
		t.Fatalf("Assignments: %v", err)
	}
	if len(rows) != 1 || rows[0].TrickID != trick.ID || rows[0].TagID != kept.ID {
		t.Errorf("Assignments = %+v, want just the live tag on the trick", rows)
	}
	if rows, _ := tags.Assignments(ctx, other.ID); len(rows) != 0 {
		t.Errorf("another user's Assignments = %+v, want none", rows)
	}
}
