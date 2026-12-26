package service

import (
	"bytes"
	"context"
	"errors"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"
)

func TestPracticeSessionService_OwnershipEnforced(t *testing.T) {
	q, pool := newTestDB(t)
	sessions := NewPracticeSessionService(pool, q)
	ctx := context.Background()

	owner := createTestUser(t, q)
	other := createTestUser(t, q)

	session, err := sessions.Create(ctx, owner.ID, newTestUUID(t), time.Now(), nil, nil)
	require.NoError(t, err, "Create")

	_, err = sessions.End(ctx, other.ID, session.ID, time.Now())
	require.ErrorIs(t, err, ErrForbidden)
	err = sessions.Delete(ctx, other.ID, session.ID)
	require.ErrorIs(t, err, ErrForbidden)

	unknown := newTestUUID(t)
	_, err = sessions.Get(ctx, owner.ID, unknown)
	require.ErrorIs(t, err, ErrNotFound)

	ended := must.OK(sessions.End(ctx, owner.ID, session.ID, time.Now()))(t, "End by the owner")
	assert.True(t, ended.EndedAt.Valid, "End did not stick: ended_at still NULL")
}

func TestPracticeSessionService_DeleteOnlyEmpty(t *testing.T) {
	q, pool := newTestDB(t)
	sessions := NewPracticeSessionService(pool, q)
	logs := NewPracticeLogService(q, pool)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)

	session, err := sessions.Create(ctx, owner.ID, newTestUUID(t), time.Now(), nil, nil)
	require.NoError(t, err, "Create")
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("session-trick"))
	require.NoError(t, err, "create trick")
	value := 10.0
	log, err := logs.Create(ctx, owner.ID, CreateLogParams{
		ID: newTestUUID(t), SessionID: session.ID, TrickID: trick.ID,
		Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation, Attempts: 1,
		SumValue: &value, MaxValue: &value, MinValue: &value, PerformedAt: time.Now(),
	})
	require.NoError(t, err, "create log")

	err = sessions.Delete(ctx, owner.ID, session.ID)
	require.ErrorIs(t, err, ErrSessionNotEmpty)
	require.NoError(t, logs.Delete(ctx, owner.ID, log.ID), "delete log")
	require.NoError(t, sessions.Delete(ctx, owner.ID, session.ID), "Delete of an emptied session")
	_, err = sessions.Get(ctx, owner.ID, session.ID)
	require.ErrorIs(t, err, ErrNotFound)
}

func TestPracticeLogService_AccessEnforced(t *testing.T) {
	q, pool := newTestDB(t)
	sessions := NewPracticeSessionService(pool, q)
	logs := NewPracticeLogService(q, pool)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)
	other := createTestUser(t, q)

	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("own-trick"))
	require.NoError(t, err, "create trick")
	privateTrick, err := tricks.Create(ctx, other.ID, newTestUUID(t), named("someone-elses-trick"))
	require.NoError(t, err, "create other's trick")
	otherSession, err := sessions.Create(ctx, other.ID, newTestUUID(t), time.Now(), nil, nil)
	require.NoError(t, err, "create other's session")
	logParams := func(sessionID, trickID pgtype.UUID) CreateLogParams {
		return CreateLogParams{
			ID: newTestUUID(t), SessionID: sessionID, TrickID: trickID,
			Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation, Attempts: 1, PerformedAt: time.Now(),
		}
	}

	_, err = logs.Create(ctx, owner.ID, logParams(pgtype.UUID{}, privateTrick.ID))
	require.ErrorIs(t, err, ErrNotFound)
	_, err = logs.Create(ctx, owner.ID, logParams(otherSession.ID, trick.ID))
	require.ErrorIs(t, err, ErrForbidden)
	_, err = logs.Create(ctx, owner.ID, logParams(newTestUUID(t), trick.ID))
	require.ErrorIs(t, err, ErrNotFound)
	_, err = logs.ListBySession(ctx, owner.ID, otherSession.ID)
	require.ErrorIs(t, err, ErrForbidden)
	_, err = logs.ListByTrick(ctx, owner.ID, privateTrick.ID, 10)
	require.ErrorIs(t, err, ErrNotFound)

	must.OK(logs.Create(ctx, owner.ID, logParams(pgtype.UUID{}, trick.ID)))(t, "Create of a standalone log of an own trick")
	list, err := logs.ListByTrick(ctx, owner.ID, trick.ID, 10)
	require.NoError(t, err)
	assert.Len(t, list, 1, "ListByTrick = %d logs, %v; want 1", len(list), err)
}

func TestPracticeSessionService_PauseResume(t *testing.T) {
	q, pool := newTestDB(t)
	sessions := NewPracticeSessionService(pool, q)
	ctx := context.Background()
	owner := createTestUser(t, q)

	start := time.Now().Add(-time.Hour).Truncate(time.Second)
	session, err := sessions.Create(ctx, owner.ID, newTestUUID(t), start, nil, nil)
	require.NoError(t, err, "Create")

	paused, err := sessions.Pause(ctx, owner.ID, session.ID, start.Add(10*time.Minute))
	require.NoError(t, err, "Pause")
	require.True(t, paused.PausedAt.Valid, "Pause did not stick: paused_at still NULL")
	// Pausing again keeps the first pause's start.
	again, err := sessions.Pause(ctx, owner.ID, session.ID, start.Add(20*time.Minute))
	require.NoError(t, err)
	assert.True(t, again.PausedAt.Time.Equal(paused.PausedAt.Time), "second Pause = %v, %v; want the first pause kept", again.PausedAt.Time, err)

	resumed, err := sessions.Resume(ctx, owner.ID, session.ID, start.Add(15*time.Minute))
	require.NoError(t, err, "Resume")
	assert.False(t, resumed.PausedAt.Valid, "after Resume: paused_at=%v paused_seconds=%d, want NULL and 300", resumed.PausedAt, resumed.PausedSeconds)
	assert.EqualValues(t, 5*60, resumed.PausedSeconds, "after Resume: paused_at=%v paused_seconds=%d, want NULL and 300", resumed.PausedAt, resumed.PausedSeconds)

	// Ending while paused counts the open pause too.
	must.OK(sessions.Pause(ctx, owner.ID, session.ID, start.Add(30*time.Minute)))(t, "Pause")
	ended, err := sessions.End(ctx, owner.ID, session.ID, start.Add(40*time.Minute))
	require.NoError(t, err, "End")
	assert.False(t, ended.PausedAt.Valid, "after End: paused_at=%v paused_seconds=%d, want NULL and 900", ended.PausedAt, ended.PausedSeconds)
	assert.EqualValues(t, 15*60, ended.PausedSeconds, "after End: paused_at=%v paused_seconds=%d, want NULL and 900", ended.PausedAt, ended.PausedSeconds)

	_, err = sessions.Pause(ctx, owner.ID, session.ID, time.Now())
	require.ErrorIs(t, err, ErrSessionEnded)
	_, err = sessions.Resume(ctx, owner.ID, session.ID, time.Now())
	require.ErrorIs(t, err, ErrSessionEnded)
}

func TestPracticeLogService_OwnershipEnforced(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q, pool)
	ctx := context.Background()

	owner := createTestUser(t, q)
	other := createTestUser(t, q)
	trick, err := tricks.Create(ctx, owner.ID, newTestUUID(t), named("log-target"))
	require.NoError(t, err, "create trick")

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
	require.NoError(t, err, "Create")

	err = logs.Delete(ctx, other.ID, log.ID)
	require.ErrorIs(t, err, ErrForbidden)

	newValue := 55.0
	updated, err := logs.Update(ctx, owner.ID, log.ID, UpdateLogParams{
		Attempts:    1,
		SumValue:    &newValue,
		MaxValue:    &newValue,
		MinValue:    &newValue,
		PerformedAt: time.Now(),
	})
	require.NoError(t, err, "Update by the owner")
	got := numericToFloat64(updated.MaxValue)
	assert.NotNil(t, got, "Update did not stick: max_value = %v, want %v", got, newValue)
	assert.InDelta(t, newValue, *got, 1e-9)

	require.NoError(t, logs.Delete(ctx, owner.ID, log.ID), "Delete by the owner")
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
	require.NoError(t, err, "Create")
	end := start.Add(time.Hour)
	_, err = sessions.UpdateTimes(ctx, owner.ID, session.ID, start, &end)
	require.ErrorIs(t, err, ErrInvalidSessionTimes)
	earlier := start.Add(-30 * time.Minute)
	updated, err := sessions.UpdateTimes(ctx, owner.ID, session.ID, earlier, nil)
	require.NoError(t, err, "UpdateTimes of a running session's start = %v", updated.StartedAt.Time)
	require.True(t, updated.StartedAt.Time.Equal(earlier), "UpdateTimes of a running session's start = %v, %v", updated.StartedAt.Time, err)
	must.OK(sessions.End(ctx, owner.ID, session.ID, end))(t, "End")
	_, err = sessions.UpdateTimes(ctx, owner.ID, session.ID, earlier, nil)
	require.ErrorIs(t, err, ErrInvalidSessionTimes)
	later := end.Add(15 * time.Minute)
	updated = must.OK(sessions.UpdateTimes(ctx, owner.ID, session.ID, earlier, &later))(t, "UpdateTimes of an ended session = %v", updated.EndedAt.Time)
	require.True(t, updated.EndedAt.Time.Equal(later), "UpdateTimes of an ended session = %v, %v", updated.EndedAt.Time, err)
}

// A user's logs page newest first, each page starting after the last
// one's oldest log, and never include another user's. Logs sharing a time
// across a page boundary are all listed.
func TestPracticeLogService_ListByUserPages(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	logs := NewPracticeLogService(q, pool)
	ctx := context.Background()

	owner := createTestUser(t, q)
	other := createTestUser(t, q)
	trickOf := map[pgtype.UUID]pgtype.UUID{}
	for _, user := range []dbgen.User{owner, other} {
		trick := must.OK(tricks.Create(ctx, user.ID, newTestUUID(t), named("paged")))(t, "create trick")
		trickOf[user.ID] = trick.ID
	}
	start := time.Date(2026, 5, 1, 10, 0, 0, 0, time.UTC)
	for i := range 5 {
		for _, user := range []dbgen.User{owner, other} {
			v := float64(i)
			must.OK(logs.Create(ctx, user.ID, CreateLogParams{
				ID: newTestUUID(t), TrickID: trickOf[user.ID], Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation,
				Attempts: 1, SumValue: &v, MaxValue: &v, MinValue: &v, PerformedAt: start.Add(time.Duration(i/2) * time.Minute),
			}))(t, "log")
		}
	}

	// Pages of two split both pairs of logs sharing a minute (0, 0, 1, 1, 2).
	var all []dbgen.PracticeLog
	before, beforeID := start.Add(time.Hour), pgtype.UUID{}
	for {
		page := must.OK(logs.ListByUser(ctx, owner.ID, before, beforeID, 2, 0))(t, "ListByUser")
		if len(page) == 0 {
			break
		}
		all = append(all, page...)
		last := page[len(page)-1]
		before, beforeID = last.PerformedAt.Time, last.ID
	}
	var minutes []int
	for i, l := range all {
		assert.Equal(t, owner.ID, l.UserID, "got another user's log %v", l.ID)
		if i > 0 && l.PerformedAt.Time.Equal(all[i-1].PerformedAt.Time) &&
			bytes.Compare(l.ID.Bytes[:], all[i-1].ID.Bytes[:]) >= 0 {
			t.Errorf("logs %v and %v at the same time out of order", all[i-1].ID, l.ID)
		}
		minutes = append(minutes, l.PerformedAt.Time.Minute())
	}
	want := []int{2, 1, 1, 0, 0}
	assert.Equal(t, want, minutes)

	// A time alone takes only the logs before it.
	page := must.OK(logs.ListByUser(ctx, owner.ID, start.Add(time.Minute), pgtype.UUID{}, 10, 0))(t, "ListByUser (time only)")
	assert.Len(t, page, 2)

	// An offset opens a page by its number.
	page = must.OK(logs.ListByUser(ctx, owner.ID, start.Add(time.Hour), pgtype.UUID{}, 2, 2))(t, "ListByUser (offset)")
	assert.Equal(t, all[2:4], page)
}

func TestPracticeSessionService_AttachLogs(t *testing.T) {
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	sessions := NewPracticeSessionService(pool, q)
	logs := NewPracticeLogService(q, pool)
	ctx := context.Background()

	owner := createTestUser(t, q)
	other := createTestUser(t, q)
	trickOf := map[pgtype.UUID]pgtype.UUID{}
	for _, user := range []dbgen.User{owner, other} {
		trick := must.OK(tricks.Create(ctx, user.ID, newTestUUID(t), named("attach")))(t, "create trick")
		trickOf[user.ID] = trick.ID
	}
	day := time.Date(2026, 5, 1, 0, 0, 0, 0, time.UTC)
	logAt := func(user dbgen.User, grain dbgen.Grain, at time.Time) dbgen.PracticeLog {
		t.Helper()
		v := 10.0
		log := must.OK(logs.Create(ctx, user.ID, CreateLogParams{
			ID: newTestUUID(t), TrickID: trickOf[user.ID], Metric: dbgen.MetricCatches, Grain: grain,
			Attempts: 1, SumValue: &v, MaxValue: &v, MinValue: &v, PerformedAt: at,
		}))(t, "log")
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
	require.NoError(t, err, "ListSessionless")
	got, want := ids(sessionless), ids([]dbgen.PracticeLog{early, later})
	assert.Equal(t, want, got)

	session, err := sessions.Create(ctx, owner.ID, newTestUUID(t), day.Add(11*time.Hour), nil, nil)
	require.NoError(t, err, "create session")
	_, err = sessions.AttachLogs(ctx, other.ID, session.ID, []pgtype.UUID{theirs.ID})
	require.ErrorIs(t, err, ErrForbidden)
	_, err = sessions.AttachLogs(ctx, owner.ID, session.ID, []pgtype.UUID{early.ID, theirs.ID})
	require.ErrorIs(t, err, ErrForbidden)
	_, err = sessions.AttachLogs(ctx, owner.ID, session.ID, []pgtype.UUID{newTestUUID(t)})
	require.ErrorIs(t, err, ErrNotFound)

	attached, err := sessions.AttachLogs(ctx, owner.ID, session.ID, []pgtype.UUID{early.ID, later.ID})
	require.NoError(t, err, "AttachLogs")
	assert.Len(t, attached, 2, "AttachLogs returned %v, want both logs in the session", ids(attached))
	assert.Equal(t, session.ID, attached[0].SessionID, "AttachLogs returned %v, want both logs in the session", ids(attached))
	inSession, err := logs.ListBySession(ctx, owner.ID, session.ID)
	require.NoError(t, err)
	assert.Len(t, inSession, 2, "ListBySession = %d logs, %v; want 2", len(inSession), err)
	// Attaching again is a no-op, not an error.
	again, err := sessions.AttachLogs(ctx, owner.ID, session.ID, []pgtype.UUID{early.ID})
	require.NoError(t, err)
	assert.Empty(t, again, "AttachLogs again = %v, %v; want nothing attached and no error", ids(again), err)

	otherSession, err := sessions.Create(ctx, owner.ID, newTestUUID(t), day.Add(12*time.Hour), nil, nil)
	require.NoError(t, err, "create second session")
	_, err = sessions.AttachLogs(ctx, owner.ID, otherSession.ID, []pgtype.UUID{early.ID})
	require.ErrorIs(t, err, ErrLogInOtherSession)

	// A summary cannot join a session holding observations of the same
	// trick and metric. practice_log_guard also keeps sessionless
	// summaries and observations of one trick apart, so those go first.
	for _, l := range []dbgen.PracticeLog{yesterday, theirs} {
		require.NoError(t, logs.Delete(ctx, l.UserID, l.ID), "delete log")
	}
	summary := logAt(owner, dbgen.GrainSummary, day.Add(8*time.Hour))
	_, err = sessions.AttachLogs(ctx, owner.ID, session.ID, []pgtype.UUID{summary.ID})
	assert.Error(t, err, "AttachLogs of a summary beside observations succeeded, want practice_log_guard to refuse it")
}

func TestPracticeSessionService_CreateIsIdempotent(t *testing.T) {
	q, pool := newTestDB(t)
	sessions := NewPracticeSessionService(pool, q)
	ctx := context.Background()
	owner := createTestUser(t, q)
	other := createTestUser(t, q)

	id := newTestUUID(t)
	started := time.Now().Add(-time.Hour)
	first := must.OK(sessions.Create(ctx, owner.ID, id, started, nil, nil))(t, "Create")
	note := "a different body"
	again := must.OK(sessions.Create(ctx, owner.ID, id, started.Add(time.Minute), nil, &note))(t, "replayed Create")
	assert.Equal(t, first.ID, again.ID)
	assert.Equal(t, first.StartedAt, again.StartedAt, "the stored row wins over the replayed body")
	assert.False(t, again.Note.Valid)

	_, err := sessions.Create(ctx, other.ID, id, started, nil, nil)
	require.ErrorIs(t, err, ErrIDTaken, "someone else's id")
}

func TestPracticeSessionService_FirstEndWins(t *testing.T) {
	q, pool := newTestDB(t)
	sessions := NewPracticeSessionService(pool, q)
	ctx := context.Background()
	owner := createTestUser(t, q)

	start := time.Now().Add(-2 * time.Hour)
	session := must.OK(sessions.Create(ctx, owner.ID, newTestUUID(t), start, nil, nil))(t, "Create")
	first := must.OK(sessions.End(ctx, owner.ID, session.ID, start.Add(30*time.Minute)))(t, "End")
	second := must.OK(sessions.End(ctx, owner.ID, session.ID, start.Add(90*time.Minute)))(t, "End again")
	assert.True(t, first.EndedAt.Time.Equal(second.EndedAt.Time), "the second end moved the first")
}

func TestPracticeLogService_CreateIsIdempotent(t *testing.T) {
	q, pool := newTestDB(t)
	sessions := NewPracticeSessionService(pool, q)
	logs := NewPracticeLogService(q, pool)
	tricks := NewTrickService(q, pool)
	ctx := context.Background()
	owner := createTestUser(t, q)
	other := createTestUser(t, q)

	session := must.OK(sessions.Create(ctx, owner.ID, newTestUUID(t), time.Now().Add(-time.Hour), nil, nil))(t, "Create")
	trick := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), named("replayed-trick")))(t, "create trick")
	value := 10.0
	params := CreateLogParams{
		ID: newTestUUID(t), SessionID: session.ID, TrickID: trick.ID,
		Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation, Attempts: 1,
		SumValue: &value, MaxValue: &value, MinValue: &value, PerformedAt: time.Now(),
	}
	first := must.OK(logs.Create(ctx, owner.ID, params))(t, "Create")
	again := must.OK(logs.Create(ctx, owner.ID, params))(t, "replayed Create")
	assert.Equal(t, first.ID, again.ID)
	listed := must.OK(logs.ListBySession(ctx, owner.ID, session.ID))(t, "ListBySession")
	assert.Len(t, listed, 1)

	_, err := logs.Create(ctx, other.ID, params)
	require.Error(t, err, "someone else's id")
}

func TestPracticeSessionService_RecordPastSession(t *testing.T) {
	q, pool := newTestDB(t)
	sessions := NewPracticeSessionService(pool, q)
	ctx := context.Background()
	owner := createTestUser(t, q)
	id := newTestUUID(t)
	start := time.Now().Add(-48 * time.Hour).Truncate(time.Second)
	end := start.Add(time.Hour)
	location, note, tag := "Convention hall", "First visit", "Conventions"
	lat, lon := 47.4, 8.5

	session := must.OK(sessions.CreatePast(ctx, owner.ID, id, start, end, &location, &note, &tag, &lat, &lon))(t)
	assert.Equal(t, dbgen.SessionStatusDone, session.Status)
	assert.True(t, end.Equal(session.EndedAt.Time))
	assert.Equal(t, location, session.Location.String)
	assert.Equal(t, note, session.Note.String)
	assert.Equal(t, tag, session.MapTag.String)
	assert.InDelta(t, lat, session.Latitude.Float64, 0.000001)
	assert.InDelta(t, lon, session.Longitude.Float64, 0.000001)
	assert.True(t, session.PinSetManually)
	assert.Empty(t, must.OK(q.ListLogsBySession(ctx, id))(t))

	replay := must.OK(sessions.CreatePast(ctx, owner.ID, id, start, end, nil, nil, nil, nil, nil))(t)
	assert.Equal(t, session, replay)

	badLink := "javascript:alert(1)"
	_, err := sessions.Edit(ctx, owner.ID, id, start, &end, &badLink, nil)
	require.ErrorIs(t, err, ErrInvalidLinkURL)

	link := "https://example.com/convention"
	session = must.OK(sessions.Edit(ctx, owner.ID, id, start, &end, &link, nil))(t)
	assert.Equal(t, link, session.LinkUrl.String)
	assert.Equal(t, tag, session.MapTag.String)
	publicPins := must.OK(q.PublicSessionCoordinates(ctx, owner.ID))(t)
	require.Len(t, publicPins, 1)
	assert.InDelta(t, lat, publicPins[0].Latitude, 0.000001)

	empty := ""
	session = must.OK(sessions.Edit(ctx, owner.ID, id, start, &end, &empty, nil))(t)
	assert.False(t, session.LinkUrl.Valid)
}

func TestPracticeLogAddsTrickToActivePlan(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	owner := createTestUser(t, q)
	sessions := NewPracticeSessionService(pool, q)
	logs := NewPracticeLogService(q, pool)
	tricks := NewTrickService(q, pool)
	start := time.Now().Add(-time.Hour)
	session := must.OK(sessions.Create(ctx, owner.ID, newTestUUID(t), start, nil, nil))(t)
	first := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), named("Cascade")))(t)
	second := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), named("Columns")))(t)
	log := func(trickID pgtype.UUID, at time.Time) {
		t.Helper()
		must.OK(logs.Create(ctx, owner.ID, CreateLogParams{
			ID: newTestUUID(t), SessionID: session.ID, TrickID: trickID,
			Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation,
			Attempts: 1, MaxValue: new(12.0), PerformedAt: at,
		}))(t)
	}

	log(first.ID, start.Add(time.Minute))
	log(first.ID, start.Add(2*time.Minute))
	items := must.OK(q.ListPlanItems(ctx, session.ID))(t)
	require.Len(t, items, 1)
	assert.Equal(t, first.ID, items[0].TrickID)

	log(second.ID, start.Add(3*time.Minute))
	items = must.OK(q.ListPlanItems(ctx, session.ID))(t)
	require.Len(t, items, 2)
	assert.Equal(t, second.ID, items[1].TrickID)

	end := start.Add(20 * time.Minute)
	must.OK(sessions.End(ctx, owner.ID, session.ID, end))(t)
	third := must.OK(tricks.Create(ctx, owner.ID, newTestUUID(t), named("Shower")))(t)
	log(third.ID, start.Add(4*time.Minute))
	assert.Len(t, must.OK(q.ListPlanItems(ctx, session.ID))(t), 2, "an ended plan keeps its original entries")
}
