package service

import (
	"context"
	"errors"
	"testing"
)

func TestTrickService_OwnershipEnforced(t *testing.T) {
	q := newTestQueries(t)
	tricks := NewTrickService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	other := createTestUser(t, q)

	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), uniqueName(t, "cascade"))
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	if _, err := tricks.Rename(ctx, other.ID, trick.ID, uniqueName(t, "hijacked")); !errors.Is(err, ErrForbidden) {
		t.Errorf("Rename by a non-owner = %v, want ErrForbidden", err)
	}
	if err := tricks.Delete(ctx, other.ID, trick.ID); !errors.Is(err, ErrForbidden) {
		t.Errorf("Delete by a non-owner = %v, want ErrForbidden", err)
	}

	unknown := newTestUUID(t)
	if _, err := tricks.Rename(ctx, owner.ID, unknown, uniqueName(t, "whatever")); !errors.Is(err, ErrNotFound) {
		t.Errorf("Rename of an unknown trick = %v, want ErrNotFound", err)
	}

	// The owner's own writes should still succeed after the rejected ones.
	newName := uniqueName(t, "reverse-cascade")
	renamed, err := tricks.Rename(ctx, owner.ID, trick.ID, newName)
	if err != nil {
		t.Fatalf("Rename by the owner: %v", err)
	}
	if !renamed.Name.Valid || renamed.Name.String != newName {
		t.Errorf("Rename did not stick: got %+v, want %q", renamed.Name, newName)
	}
	if err := tricks.Delete(ctx, owner.ID, trick.ID); err != nil {
		t.Fatalf("Delete by the owner: %v", err)
	}

	list, err := tricks.List(ctx, owner.ID)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	for _, tr := range list {
		if tr.ID == trick.ID {
			t.Error("deleted trick still appears in List")
		}
	}
}
