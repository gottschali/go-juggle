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

	tag, err := tags.Create(ctx, owner.ID, newTestUUID(t), uniqueName(t, "warmup"), nil)
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	if _, err := tags.Update(ctx, other.ID, tag.ID, TagPatch{Name: ptr(uniqueName(t, "hijacked"))}); !errors.Is(err, ErrForbidden) {
		t.Errorf("Rename by a non-owner = %v, want ErrForbidden", err)
	}
	if err := tags.Delete(ctx, other.ID, tag.ID); !errors.Is(err, ErrForbidden) {
		t.Errorf("Delete by a non-owner = %v, want ErrForbidden", err)
	}

	unknown := newTestUUID(t)
	if _, err := tags.Update(ctx, owner.ID, unknown, TagPatch{Name: ptr(uniqueName(t, "whatever"))}); !errors.Is(err, ErrNotFound) {
		t.Errorf("Rename of an unknown tag = %v, want ErrNotFound", err)
	}

	// The owner's own writes should still succeed after the rejected ones.
	newName := uniqueName(t, "reverse-warmup")
	renamed, err := tags.Update(ctx, owner.ID, tag.ID, TagPatch{Name: &newName})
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
	tag, err := tags.Create(ctx, owner.ID, newTestUUID(t), uniqueName(t, "warmup"), nil)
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
	personal, err := tags.Create(ctx, owner.ID, newTestUUID(t), "personal", nil)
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
	kept, err := tags.Create(ctx, owner.ID, newTestUUID(t), uniqueName(t, "kept"), nil)
	if err != nil {
		t.Fatalf("create tag: %v", err)
	}
	deleted, err := tags.Create(ctx, owner.ID, newTestUUID(t), uniqueName(t, "deleted"), nil)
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

func TestCheckTagColor(t *testing.T) {
	for _, color := range []string{"blue", "grape", "indigo"} {
		if err := checkTagColor(color); err != nil {
			t.Errorf("checkTagColor(%q) = %v, want nil", color, err)
		}
	}
	for _, color := range []string{"", "b", "#ff0000", "Blue", "var(--x)", "averyverylongcolorname"} {
		if err := checkTagColor(color); !errors.Is(err, ErrInvalidTagColor) {
			t.Errorf("checkTagColor(%q) = %v, want ErrInvalidTagColor", color, err)
		}
	}
}

func TestTagService_Color(t *testing.T) {
	q := newTestQueries(t)
	tags := NewTagService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)

	tag, err := tags.Create(ctx, owner.ID, newTestUUID(t), uniqueName(t, "colored"), ptr("grape"))
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	if tag.Color.String != "grape" {
		t.Errorf("created color = %q, want grape", tag.Color.String)
	}

	// A patch that says nothing about the color keeps it.
	renamed, err := tags.Update(ctx, owner.ID, tag.ID, TagPatch{Name: ptr(uniqueName(t, "still-colored"))})
	if err != nil {
		t.Fatalf("Update: %v", err)
	}
	if renamed.Color.String != "grape" {
		t.Errorf("color after a rename = %q, want grape", renamed.Color.String)
	}

	// An empty color clears it back to the derived one.
	cleared, err := tags.Update(ctx, owner.ID, tag.ID, TagPatch{Color: ptr("")})
	if err != nil {
		t.Fatalf("Update clearing the color: %v", err)
	}
	if cleared.Color.Valid {
		t.Errorf("cleared color = %q, want none", cleared.Color.String)
	}

	if _, err := tags.Create(ctx, owner.ID, newTestUUID(t), uniqueName(t, "bad"), ptr("#ff0000")); !errors.Is(err, ErrInvalidTagColor) {
		t.Errorf("Create with a literal color = %v, want ErrInvalidTagColor", err)
	}
}
