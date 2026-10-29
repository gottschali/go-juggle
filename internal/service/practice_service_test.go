package service

import (
	"bytes"
	"context"
	"errors"
	"slices"
	"testing"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

func TestPracticeSessionService_OwnershipEnforced(t *testing.T) {
	q, pool := newTestDB(t)
	sessions := NewPracticeSessionService(pool, q)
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
	sessions := NewPracticeSessionService(pool, q)
	logs := NewPracticeLogService(q)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)

	session, err := sessions.Create(ctx, owner.ID, newTestUUID(t), time.Now(), nil, nil)
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("session-trick"))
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

func TestPracticeLogService_AccessEnforced(t *testing.T) {
	q, pool := newTestDB(t)
	sessions := NewPracticeSessionService(pool, q)
	logs := NewPracticeLogService(q)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)
	other := createTestUser(t, q)

	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("own-trick"))
	if err != nil {
		t.Fatalf("create trick: %v", err)
	}
	privateTrick, err := tricks.Create(ctx, other.ID, newTestUUID(t), named("someone-elses-trick"))
	if err != nil {
		t.Fatalf("create other's trick: %v", err)
	}
	otherSession, err := sessions.Create(ctx, other.ID, newTestUUID(t), time.Now(), nil, nil)
	if err != nil {
		t.Fatalf("create other's session: %v", err)
	}
	logParams := func(sessionID, trickID pgtype.UUID) CreateLogParams {
		return CreateLogParams{
			ID: newTestUUID(t), SessionID: sessionID, TrickID: trickID,
			Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation, Attempts: 1, PerformedAt: time.Now(),
		}
	}

	if _, err := logs.Create(ctx, owner.ID, logParams(pgtype.UUID{}, privateTrick.ID)); !errors.Is(err, ErrNotFound) {
		t.Errorf("Create of a log of another user's private trick = %v, want ErrNotFound", err)
	}
	if _, err := logs.Create(ctx, owner.ID, logParams(otherSession.ID, trick.ID)); !errors.Is(err, ErrForbidden) {
		t.Errorf("Create of a log in another user's session = %v, want ErrForbidden", err)
	}
	if _, err := logs.Create(ctx, owner.ID, logParams(newTestUUID(t), trick.ID)); !errors.Is(err, ErrNotFound) {
		t.Errorf("Create of a log in an unknown session = %v, want ErrNotFound", err)
	}
	if _, err := logs.ListBySession(ctx, owner.ID, otherSession.ID); !errors.Is(err, ErrForbidden) {
		t.Errorf("ListBySession of another user's session = %v, want ErrForbidden", err)
	}
	if _, err := logs.ListByTrick(ctx, owner.ID, privateTrick.ID, 10); !errors.Is(err, ErrNotFound) {
		t.Errorf("ListByTrick of another user's private trick = %v, want ErrNotFound", err)
	}

	if _, err := logs.Create(ctx, owner.ID, logParams(pgtype.UUID{}, trick.ID)); err != nil {
		t.Fatalf("Create of a standalone log of an own trick: %v", err)
	}
	if list, err := logs.ListByTrick(ctx, owner.ID, trick.ID, 10); err != nil || len(list) != 1 {
		t.Errorf("ListByTrick = %d logs, %v; want 1", len(list), err)
	}
}

func TestPracticeSessionService_PauseResume(t *testing.T) {
	q, pool := newTestDB(t)
	sessions := NewPracticeSessionService(pool, q)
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
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("log-target"))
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
	q, pool := newTestDB(t)
	sessions := NewPracticeSessionService(pool, q)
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

// A user's logs page newest first, each page starting after the last
// one's oldest log, and never include another user's. Logs sharing a time
// across a page boundary are all listed.
func TestPracticeLogService_ListByUserPages(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	other := createTestUser(t, q)
	trickOf := map[pgtype.UUID]pgtype.UUID{}
	for _, user := range []dbgen.User{owner, other} {
		trick, err := tricks.Create(ctx, user.ID, newTestUUID(t), named("paged"))
		if err != nil {
			t.Fatalf("create trick: %v", err)
		}
		trickOf[user.ID] = trick.ID
	}
	start := time.Date(2026, 5, 1, 10, 0, 0, 0, time.UTC)
	for i := range 5 {
		for _, user := range []dbgen.User{owner, other} {
			v := float64(i)
			if _, err := logs.Create(ctx, user.ID, CreateLogParams{
				ID: newTestUUID(t), TrickID: trickOf[user.ID], Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation,
				Attempts: 1, SumValue: &v, MaxValue: &v, MinValue: &v, PerformedAt: start.Add(time.Duration(i/2) * time.Minute),
			}); err != nil {
				t.Fatalf("log: %v", err)
			}
		}
	}

	// Pages of two split both pairs of logs sharing a minute (0, 0, 1, 1, 2).
	var all []dbgen.PracticeLog
	before, beforeID := start.Add(time.Hour), pgtype.UUID{}
	for {
		page, err := logs.ListByUser(ctx, owner.ID, before, beforeID, 2)
		if err != nil {
			t.Fatalf("ListByUser: %v", err)
		}
		if len(page) == 0 {
			break
		}
		all = append(all, page...)
		last := page[len(page)-1]
		before, beforeID = last.PerformedAt.Time, last.ID
	}
	var minutes []int
	for i, l := range all {
		if l.UserID != owner.ID {
			t.Errorf("got another user's log %v", l.ID)
		}
		if i > 0 && l.PerformedAt.Time.Equal(all[i-1].PerformedAt.Time) &&
			bytes.Compare(l.ID.Bytes[:], all[i-1].ID.Bytes[:]) >= 0 {
			t.Errorf("logs %v and %v at the same time out of order", all[i-1].ID, l.ID)
		}
		minutes = append(minutes, l.PerformedAt.Time.Minute())
	}
	if want := []int{2, 1, 1, 0, 0}; !slices.Equal(minutes, want) {
		t.Errorf("minutes = %v, want %v", minutes, want)
	}

	// A time alone takes only the logs before it.
	page, err := logs.ListByUser(ctx, owner.ID, start.Add(time.Minute), pgtype.UUID{}, 10)
	if err != nil {
		t.Fatalf("ListByUser (time only): %v", err)
	}
	if len(page) != 2 {
		t.Errorf("logs before minute 1 = %d, want 2", len(page))
	}
}

func TestPracticeSessionService_AttachLogs(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	sessions := NewPracticeSessionService(pool, q)
	logs := NewPracticeLogService(q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	other := createTestUser(t, q)
	trickOf := map[pgtype.UUID]pgtype.UUID{}
	for _, user := range []dbgen.User{owner, other} {
		trick, err := tricks.Create(ctx, user.ID, newTestUUID(t), named("attach"))
		if err != nil {
			t.Fatalf("create trick: %v", err)
		}
		trickOf[user.ID] = trick.ID
	}
	day := time.Date(2026, 5, 1, 0, 0, 0, 0, time.UTC)
	logAt := func(user dbgen.User, grain dbgen.Grain, at time.Time) dbgen.PracticeLog {
		t.Helper()
		v := 10.0
		log, err := logs.Create(ctx, user.ID, CreateLogParams{
			ID: newTestUUID(t), TrickID: trickOf[user.ID], Metric: dbgen.MetricCatches, Grain: grain,
			Attempts: 1, SumValue: &v, MaxValue: &v, MinValue: &v, PerformedAt: at,
		})
		if err != nil {
			t.Fatalf("log: %v", err)
		}
		return log
	}
	ids := func(list []dbgen.PracticeLog) []pgtype.UUID {
		out := []pgtype.UUID{}
		for _, l := range list {
			out = append(out, l.ID)
		}
		return out
	}
	early := logAt(owner, dbgen.GrainObservation, day.Add(9*time.Hour))
	later := logAt(owner, dbgen.GrainObservation, day.Add(10*time.Hour))
	yesterday := logAt(owner, dbgen.GrainObservation, day.Add(-time.Hour))
	theirs := logAt(other, dbgen.GrainObservation, day.Add(9*time.Hour))

	sessionless, err := logs.ListSessionless(ctx, owner.ID, day, day.Add(24*time.Hour), 50)
	if err != nil {
		t.Fatalf("ListSessionless: %v", err)
	}
	if got, want := ids(sessionless), ids([]dbgen.PracticeLog{early, later}); !slices.Equal(got, want) {
		t.Errorf("ListSessionless = %v, want the day's two logs %v", got, want)
	}

	session, err := sessions.Create(ctx, owner.ID, newTestUUID(t), day.Add(11*time.Hour), nil, nil)
	if err != nil {
		t.Fatalf("create session: %v", err)
	}
	if _, err := sessions.AttachLogs(ctx, other.ID, session.ID, []pgtype.UUID{theirs.ID}); !errors.Is(err, ErrForbidden) {
		t.Errorf("AttachLogs into another user's session = %v, want ErrForbidden", err)
	}
	if _, err := sessions.AttachLogs(ctx, owner.ID, session.ID, []pgtype.UUID{early.ID, theirs.ID}); !errors.Is(err, ErrForbidden) {
		t.Errorf("AttachLogs of another user's log = %v, want ErrForbidden", err)
	}
	if _, err := sessions.AttachLogs(ctx, owner.ID, session.ID, []pgtype.UUID{newTestUUID(t)}); !errors.Is(err, ErrNotFound) {
		t.Errorf("AttachLogs of an unknown log = %v, want ErrNotFound", err)
	}

	attached, err := sessions.AttachLogs(ctx, owner.ID, session.ID, []pgtype.UUID{early.ID, later.ID})
	if err != nil {
		t.Fatalf("AttachLogs: %v", err)
	}
	if len(attached) != 2 || attached[0].SessionID != session.ID {
		t.Errorf("AttachLogs returned %v, want both logs in the session", ids(attached))
	}
	if inSession, err := logs.ListBySession(ctx, owner.ID, session.ID); err != nil || len(inSession) != 2 {
		t.Errorf("ListBySession = %d logs, %v; want 2", len(inSession), err)
	}
	// Attaching again is a no-op, not an error.
	if again, err := sessions.AttachLogs(ctx, owner.ID, session.ID, []pgtype.UUID{early.ID}); err != nil || len(again) != 0 {
		t.Errorf("AttachLogs again = %v, %v; want nothing attached and no error", ids(again), err)
	}

	otherSession, err := sessions.Create(ctx, owner.ID, newTestUUID(t), day.Add(12*time.Hour), nil, nil)
	if err != nil {
		t.Fatalf("create second session: %v", err)
	}
	if _, err := sessions.AttachLogs(ctx, owner.ID, otherSession.ID, []pgtype.UUID{early.ID}); !errors.Is(err, ErrLogInOtherSession) {
		t.Errorf("AttachLogs of a log in another session = %v, want ErrLogInOtherSession", err)
	}

	// A summary cannot join a session holding observations of the same
	// trick and metric. practice_log_guard also keeps sessionless
	// summaries and observations of one trick apart, so those go first.
	for _, l := range []dbgen.PracticeLog{yesterday, theirs} {
		if err := logs.Delete(ctx, l.UserID, l.ID); err != nil {
			t.Fatalf("delete log: %v", err)
		}
	}
	summary := logAt(owner, dbgen.GrainSummary, day.Add(8*time.Hour))
	if _, err := sessions.AttachLogs(ctx, owner.ID, session.ID, []pgtype.UUID{summary.ID}); err == nil {
		t.Error("AttachLogs of a summary beside observations succeeded, want practice_log_guard to refuse it")
	}
}
