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

func TestPracticeSessionService_DeleteOnlyEmpty(t *testing.T) {
	q, pool := newTestDB(t)
	sessions := NewPracticeSessionService(q)
	logs := NewPracticeLogService(q)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)

	session, err := sessions.Create(ctx, owner.ID, newTestUUID(t), time.Now(), nil, nil)
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named(uniqueName(t, "session-trick")))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	value := 10.0
	log, err := logs.Create(ctx, owner.ID, CreateLogParams{
		ID: newTestUUID(t), SessionID: session.ID, TrickID: trick.ID,
		Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation, Attempts: 1,
		SumValue: &value, MaxValue: &value, MinValue: &value, PerformedAt: time.Now(),
	})
	if err != nil {
		t.Fatalf("create log: %v", err)
	}

	if err := sessions.Delete(ctx, owner.ID, session.ID); !errors.Is(err, ErrSessionNotEmpty) {
		t.Fatalf("Delete of a session with logs = %v, want ErrSessionNotEmpty", err)
	}
	if err := logs.Delete(ctx, owner.ID, log.ID); err != nil {
		t.Fatalf("delete log: %v", err)
	}
	if err := sessions.Delete(ctx, owner.ID, session.ID); err != nil {
		t.Fatalf("Delete of an emptied session: %v", err)
	}
	if _, err := sessions.Get(ctx, owner.ID, session.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("Get after Delete = %v, want ErrNotFound", err)
	}
}

func TestPracticeSessionService_PauseResume(t *testing.T) {
	q := newTestQueries(t)
	sessions := NewPracticeSessionService(q)
	ctx := context.Background()
	owner := createTestUser(t, q)

	start := time.Now().Add(-time.Hour).Truncate(time.Second)
	session, err := sessions.Create(ctx, owner.ID, newTestUUID(t), start, nil, nil)
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	paused, err := sessions.Pause(ctx, owner.ID, session.ID, start.Add(10*time.Minute))
	if err != nil {
		t.Fatalf("Pause: %v", err)
	}
	if !paused.PausedAt.Valid {
		t.Fatal("Pause did not stick: paused_at still NULL")
	}
	// Pausing again keeps the first pause's start.
	again, err := sessions.Pause(ctx, owner.ID, session.ID, start.Add(20*time.Minute))
	if err != nil || !again.PausedAt.Time.Equal(paused.PausedAt.Time) {
		t.Errorf("second Pause = %v, %v; want the first pause kept", again.PausedAt.Time, err)
	}

	resumed, err := sessions.Resume(ctx, owner.ID, session.ID, start.Add(15*time.Minute))
	if err != nil {
		t.Fatalf("Resume: %v", err)
	}
	if resumed.PausedAt.Valid || resumed.PausedSeconds != 5*60 {
		t.Errorf("after Resume: paused_at=%v paused_seconds=%d, want NULL and 300", resumed.PausedAt, resumed.PausedSeconds)
	}

	// Ending while paused counts the open pause too.
	if _, err := sessions.Pause(ctx, owner.ID, session.ID, start.Add(30*time.Minute)); err != nil {
		t.Fatalf("Pause: %v", err)
	}
	ended, err := sessions.End(ctx, owner.ID, session.ID, start.Add(40*time.Minute))
	if err != nil {
		t.Fatalf("End: %v", err)
	}
	if ended.PausedAt.Valid || ended.PausedSeconds != 15*60 {
		t.Errorf("after End: paused_at=%v paused_seconds=%d, want NULL and 900", ended.PausedAt, ended.PausedSeconds)
	}

	if _, err := sessions.Pause(ctx, owner.ID, session.ID, time.Now()); !errors.Is(err, ErrSessionEnded) {
		t.Errorf("Pause of an ended session = %v, want ErrSessionEnded", err)
	}
	if _, err := sessions.Resume(ctx, owner.ID, session.ID, time.Now()); !errors.Is(err, ErrSessionEnded) {
		t.Errorf("Resume of an ended session = %v, want ErrSessionEnded", err)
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

func TestCheckSessionTimes(t *testing.T) {
	now := time.Date(2026, 10, 5, 12, 0, 0, 0, time.UTC)
	at := func(d time.Duration) *time.Time { v := now.Add(d); return &v }
	tests := []struct {
		name  string
		start time.Time
		end   *time.Time
		ok    bool
	}{
		{"running", now.Add(-time.Hour), nil, true},
		{"an hour", now.Add(-2 * time.Hour), at(-time.Hour), true},
		{"a whole day", now.Add(-25 * time.Hour), at(-time.Hour), true},
		{"within the clock slack", now.Add(30 * time.Second), nil, true},
		{"starts in the future", now.Add(time.Hour), nil, false},
		{"ends in the future", now.Add(-time.Hour), at(time.Hour), false},
		{"ends before it starts", now.Add(-time.Hour), at(-2 * time.Hour), false},
		{"ends as it starts", now.Add(-time.Hour), at(-time.Hour), false},
		{"longer than a day", now.Add(-26 * time.Hour), at(-time.Hour), false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := checkSessionTimes(tt.start, tt.end, now)
			if tt.ok && err != nil {
				t.Errorf("checkSessionTimes = %v, want ok", err)
			}
			if !tt.ok && !errors.Is(err, ErrInvalidSessionTimes) {
				t.Errorf("checkSessionTimes = %v, want ErrInvalidSessionTimes", err)
			}
		})
	}
}

func TestPracticeSessionService_UpdateTimes(t *testing.T) {
	q := newTestQueries(t)
	sessions := NewPracticeSessionService(q)
	ctx := context.Background()
	owner := createTestUser(t, q)

	start := time.Now().Add(-3 * time.Hour).Truncate(time.Second)
	session, err := sessions.Create(ctx, owner.ID, newTestUUID(t), start, nil, nil)
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	end := start.Add(time.Hour)
	if _, err := sessions.UpdateTimes(ctx, owner.ID, session.ID, start, &end); !errors.Is(err, ErrInvalidSessionTimes) {
		t.Errorf("UpdateTimes with an end on a running session = %v, want ErrInvalidSessionTimes", err)
	}
	earlier := start.Add(-30 * time.Minute)
	updated, err := sessions.UpdateTimes(ctx, owner.ID, session.ID, earlier, nil)
	if err != nil || !updated.StartedAt.Time.Equal(earlier) {
		t.Fatalf("UpdateTimes of a running session's start = %v, %v", updated.StartedAt.Time, err)
	}
	if _, err := sessions.End(ctx, owner.ID, session.ID, end); err != nil {
		t.Fatalf("End: %v", err)
	}
	if _, err := sessions.UpdateTimes(ctx, owner.ID, session.ID, earlier, nil); !errors.Is(err, ErrInvalidSessionTimes) {
		t.Errorf("UpdateTimes without an end on an ended session = %v, want ErrInvalidSessionTimes", err)
	}
	later := end.Add(15 * time.Minute)
	updated, err = sessions.UpdateTimes(ctx, owner.ID, session.ID, earlier, &later)
	if err != nil || !updated.EndedAt.Time.Equal(later) {
		t.Fatalf("UpdateTimes of an ended session = %v, %v", updated.EndedAt.Time, err)
	}
}
