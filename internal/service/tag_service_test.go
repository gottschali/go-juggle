package service

import (
	"context"
	"testing"
)

func TestTagService_AssignAfterRemove(t *testing.T) {
	q := newTestQueries(t)
	tricks := NewTrickService(q)
	tags := NewTagService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), uniqueName(t, "back-cross"))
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
	assigned, err := tags.ListForTrick(ctx, trick.ID)
	if err != nil {
		t.Fatalf("ListForTrick: %v", err)
	}
	if len(assigned) != 1 || assigned[0].ID != tag.ID {
		t.Fatalf("ListForTrick after assign = %+v, want [%v]", assigned, tag.ID)
	}

	if err := tags.RemoveFromTrick(ctx, trick.ID, tag.ID, owner.ID); err != nil {
		t.Fatalf("RemoveFromTrick: %v", err)
	}
	assigned, err = tags.ListForTrick(ctx, trick.ID)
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
	assigned, err = tags.ListForTrick(ctx, trick.ID)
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
