package service

import (
	"context"
	"errors"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

func TestPracticeSessionService_OwnershipEnforced(t *testing.T) {
	q := newTestQueries(t)
	sessions := NewPracticeSessionService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	other := createTestUser(t, q)

	session, err := sessions.Create(ctx, owner.ID, newTestUUID(t), time.Now(), nil, nil)
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	if _, err := sessions.End(ctx, other.ID, session.ID, time.Now()); !errors.Is(err, ErrForbidden) {
		t.Errorf("End by a non-owner = %v, want ErrForbidden", err)
	}
	if err := sessions.Delete(ctx, other.ID, session.ID); !errors.Is(err, ErrForbidden) {
		t.Errorf("Delete by a non-owner = %v, want ErrForbidden", err)
	}

	unknown := newTestUUID(t)
	if _, err := sessions.Get(ctx, owner.ID, unknown); !errors.Is(err, ErrNotFound) {
		t.Errorf("Get of an unknown session = %v, want ErrNotFound", err)
	}

	ended, err := sessions.End(ctx, owner.ID, session.ID, time.Now())
	if err != nil {
		t.Fatalf("End by the owner: %v", err)
	}
	if !ended.EndedAt.Valid {
		t.Error("End did not stick: ended_at still NULL")
	}
}

func TestPracticeLogService_OwnershipEnforced(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	other := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named(uniqueName(t, "log-target")))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}

	value := 40.0
	log, err := logs.Create(ctx, owner.ID, CreateLogParams{
		ID:          newTestUUID(t),
		TrickID:     trick.ID,
		Metric:      dbgen.MetricCatches,
		Grain:       dbgen.GrainObservation,
		Attempts:    1,
		SumValue:    &value,
		MaxValue:    &value,
		MinValue:    &value,
		PerformedAt: time.Now(),
	})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	if err := logs.Delete(ctx, other.ID, log.ID); !errors.Is(err, ErrForbidden) {
		t.Errorf("Delete by a non-owner = %v, want ErrForbidden", err)
	}

	newValue := 55.0
	updated, err := logs.Update(ctx, owner.ID, log.ID, UpdateLogParams{
		Attempts:    1,
		SumValue:    &newValue,
		MaxValue:    &newValue,
		MinValue:    &newValue,
		PerformedAt: time.Now(),
	})
	if err != nil {
		t.Fatalf("Update by the owner: %v", err)
	}
	if got := numericToFloat64(updated.MaxValue); got == nil || *got != newValue {
		t.Errorf("Update did not stick: max_value = %v, want %v", got, newValue)
	}

	if err := logs.Delete(ctx, owner.ID, log.ID); err != nil {
		t.Fatalf("Delete by the owner: %v", err)
	}
}
