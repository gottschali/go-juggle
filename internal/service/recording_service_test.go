package service

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/limits"
	"github.com/gottschali/go-juggle/internal/must"
)

func TestParseRecording(t *testing.T) {
	const head = `{"version":1,"id":"a","startedAt":"2026-12-27T18:05:00+01:00","runs":`
	for name, tt := range map[string]struct {
		doc, refused string
	}{
		"smallest run":      {head + `[{"n":1,"seconds":3.5}]}`, ""},
		"no runs":           {head + `[]}`, ""},
		"unknown fields":    {head + `[{"n":1,"catches":3,"regularity":0.8}],"battery":80}`, ""},
		"whole as a float":  {`{"version":1.0,"id":"a","startedAt":"2026-12-27T18:05:00Z","runs":[{"n":1.0,"catches":52.0}]}`, ""},
		"half a catch":      {head + `[{"n":1,"catches":3.5}]}`, "whole number"},
		"nothing measured":  {head + `[{"n":1}]}`, "needs seconds, catches or handCatches"},
		"no number":         {head + `[{"seconds":2}]}`, "n is missing"},
		"negative catches":  {head + `[{"n":1,"catches":-1}]}`, "catches is out of range"},
		"no length":         {head + `[{"n":1,"seconds":0}]}`, "seconds is out of range"},
		"another version":   {`{"version":2,"id":"a","startedAt":"2026-12-27T18:05:00Z","runs":[]}`, "version 2"},
		"no id":             {`{"version":1,"startedAt":"2026-12-27T18:05:00Z","runs":[]}`, "id is missing"},
		"no start":          {`{"version":1,"id":"a","runs":[]}`, "startedAt is missing"},
		"no runs field":     {`{"version":1,"id":"a","startedAt":"2026-12-27T18:05:00Z"}`, "runs is missing"},
		"ends before start": {`{"version":1,"id":"a","startedAt":"2026-12-27T18:05:00Z","endedAt":"2026-12-27T17:05:00Z","runs":[]}`, "endedAt is before"},
		"not JSON":          {`runs`, "invalid"},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := ParseRecording([]byte(tt.doc))
			if tt.refused == "" {
				require.NoError(t, err)
				return
			}
			require.ErrorIs(t, err, ErrInvalidRecording)
			assert.ErrorContains(t, err, tt.refused)
		})
	}
}

// The examples published with the contract are read without a complaint.
func TestParseRecording_Examples(t *testing.T) {
	dir := "../../doc/watch/examples/"
	read := 0
	for _, f := range must.OK(os.ReadDir(dir))(t) {
		raw := must.OK(os.ReadFile(dir + f.Name()))(t)
		var doc map[string]any
		require.NoError(t, json.Unmarshal(raw, &doc))
		if _, session := doc["runs"]; !session {
			continue
		}
		_, err := ParseRecording(raw)
		require.NoError(t, err, f.Name())
		read++
	}
	assert.Positive(t, read)
}

func TestTotalCatches(t *testing.T) {
	left := dbgen.NullHandSide{HandSide: dbgen.HandSideLeft, Valid: true}
	right := dbgen.NullHandSide{HandSide: dbgen.HandSideRight, Valid: true}
	for _, tt := range []struct {
		notation string
		wrist    dbgen.NullHandSide
		hand     int
		want     int
	}{
		{"3", left, 10, 20},
		{"441", right, 26, 52},
		{"51", left, 7, 14},
		{"40", left, 10, 10},
		{"40", right, 10, 10},
		{"5340", dbgen.NullHandSide{}, 10, 20},
		{"", left, 10, 20},
		{"not a siteswap", left, 10, 20},
	} {
		t.Run(fmt.Sprintf("%s %s", tt.notation, tt.wrist.HandSide), func(t *testing.T) {
			assert.Equal(t, tt.want, totalCatches(tt.hand, tt.notation, tt.wrist))
		})
	}
	// Two to one, so the wrist decides which.
	assert.ElementsMatch(t, []int{15, 30}, []int{totalCatches(10, "5340", left), totalCatches(10, "5340", right)})
}

// recordingTest is an account with a trick, for the imports below.
type recordingTest struct {
	*testing.T
	q      *dbgen.Queries
	s      *RecordingService
	logs   *PracticeLogService
	tricks *TrickService
	merge  *GuestMergeService
	user   pgtype.UUID
	trick  dbgen.Trick // a 441
	start  time.Time
}

func newRecordingTest(t *testing.T) *recordingTest {
	t.Helper()
	q, pool := newTestDB(t)
	tricks := NewTrickService(q, pool)
	user := createTestUser(t, q)
	trick := must.OK(tricks.Create(t.Context(), user.ID, newTestUUID(t), TrickFields{Siteswap: "441"}))(t)
	return &recordingTest{
		T: t, q: q, s: NewRecordingService(pool, q, tricks), logs: NewPracticeLogService(q, pool), tricks: tricks, merge: NewGuestMergeService(q, pool),
		user: user.ID, trick: trick, start: time.Now().Add(-2 * time.Hour).Truncate(time.Second),
	}
}

// doc is a session with runs, each a JSON object; "TRICK" in one is the
// trick's id. ended says after how long the session was over, 0 for not yet.
func (r *recordingTest) doc(id string, ended time.Duration, runs ...string) Recording {
	r.Helper()
	doc := map[string]any{"version": 1, "id": id, "startedAt": r.start, "device": map[string]string{"app": "Juggle Watch", "model": "Fenix", "wrist": "left"}}
	if ended > 0 {
		doc["endedAt"] = r.start.Add(ended)
	}
	list := []json.RawMessage{}
	for _, run := range runs {
		list = append(list, json.RawMessage(run))
	}
	doc["runs"] = list
	return must.OK(ParseRecording(must.OK(json.Marshal(doc))(r.T)))(r.T)
}

func (r *recordingTest) run(n int, rest string) string {
	return fmt.Sprintf(`{"n":%d,"at":%d,"trickId":%q,%s}`, n, n*60, r.trick.ID.String(), rest)
}

func (r *recordingTest) send(doc Recording) RecordingResult {
	r.Helper()
	return must.OK(r.s.Import(r.Context(), r.user, doc))(r.T)
}

func (r *recordingTest) session(id pgtype.UUID) dbgen.PracticeSession {
	r.Helper()
	return must.OK(r.q.GetPracticeSession(r.Context(), id))(r.T)
}

func (r *recordingTest) sessionLogs(id pgtype.UUID) []dbgen.PracticeLog {
	r.Helper()
	return must.OK(r.logs.ListBySession(r.Context(), r.user, id))(r.T)
}

func TestImportRecording_KnownTrickBecomesLogs(t *testing.T) {
	r := newRecordingTest(t)
	got := r.send(r.doc("a", time.Hour,
		r.run(1, `"catches":52,"seconds":15.2`),
		r.run(2, `"seconds":30`),
		r.run(3, `"handCatches":10,"seconds":6,"propType":"club"`),
	))
	assert.Equal(t, 3, got.Added)
	assert.Zero(t, got.Unsorted)

	session := r.session(got.SessionID)
	assert.Equal(t, dbgen.SessionStatusDone, session.Status)
	assert.WithinDuration(t, r.start.Add(time.Hour), session.EndedAt.Time, 0)
	assert.Equal(t, "Juggle Watch, Fenix", session.RecorderDevice.String)

	logs := r.sessionLogs(got.SessionID)
	require.Len(t, logs, 3)
	assert.Equal(t, dbgen.MetricCatches, logs[0].Metric)
	assert.InDelta(t, 52, *numericToFloat64(logs[0].SumValue), 0)
	assert.InDelta(t, 15.2, *numericToFloat64(logs[0].DurationSeconds), 0)
	assert.WithinDuration(t, r.start.Add(time.Minute), logs[0].PerformedAt.Time, 0)
	assert.Equal(t, dbgen.MetricDuration, logs[1].Metric)
	assert.InDelta(t, 30, *numericToFloat64(logs[1].SumValue), 0)
	// The other hand of a 441 catches as many.
	assert.InDelta(t, 20, *numericToFloat64(logs[2].SumValue), 0)
	assert.Equal(t, dbgen.PropKindClubs, logs[2].Prop.PropKind)
}

func TestImportRecording_RepeatsAndPieces(t *testing.T) {
	r := newRecordingTest(t)
	first := r.doc("a", 0, r.run(1, `"catches":10`), r.run(2, `"catches":11`))
	id := r.send(first).SessionID
	// Still going on the watch, but no session that runs in the app.
	assert.Equal(t, dbgen.SessionStatusDone, r.session(id).Status)
	assert.WithinDuration(t, r.start.Add(2*time.Minute), r.session(id).EndedAt.Time, 0)

	again := r.send(first)
	assert.Equal(t, RecordingResult{SessionID: id, Skipped: 2}, again)

	last := r.send(r.doc("a", 30*time.Minute, r.run(2, `"catches":99`), r.run(5, `"catches":12`)))
	assert.Equal(t, RecordingResult{SessionID: id, Added: 1, Skipped: 1}, last)
	assert.WithinDuration(t, r.start.Add(30*time.Minute), r.session(id).EndedAt.Time, 0)
	assert.Len(t, r.sessionLogs(id), 3)

	// A late run and an earlier end leave the end where it is; a later one moves it.
	r.send(r.doc("a", 0, r.run(6, `"catches":3`)))
	r.send(r.doc("a", 20*time.Minute))
	assert.WithinDuration(t, r.start.Add(30*time.Minute), r.session(id).EndedAt.Time, 0)
	r.send(r.doc("a", 40*time.Minute))
	assert.WithinDuration(t, r.start.Add(40*time.Minute), r.session(id).EndedAt.Time, 0)

	// The same id is another session for somebody else.
	other := createTestUser(t, r.q)
	theirs := must.OK(r.s.Import(t.Context(), other.ID, first))(t)
	assert.NotEqual(t, id, theirs.SessionID)
	assert.Equal(t, 2, theirs.Unsorted, "the trick is not theirs")
}

func TestImportRecording_KeepsWhatTheJugglerChanged(t *testing.T) {
	r := newRecordingTest(t)
	doc := r.doc("a", time.Hour, r.run(1, `"catches":10`), r.run(2, `"seconds":5`))
	id := r.send(doc).SessionID
	sessions := NewPracticeSessionService(r.s.db, r.q)
	shorter := r.start.Add(20 * time.Minute)
	must.OK(sessions.UpdateTimes(t.Context(), r.user, id, r.start, &shorter))(t)
	logs := r.sessionLogs(id)
	require.NoError(t, r.logs.Delete(t.Context(), r.user, logs[0].ID))

	assert.Equal(t, 2, r.send(doc).Skipped)
	assert.WithinDuration(t, shorter, r.session(id).EndedAt.Time, 0)
	assert.Len(t, r.sessionLogs(id), 1)

	require.NoError(t, r.logs.Delete(t.Context(), r.user, logs[1].ID))
	require.NoError(t, sessions.Delete(t.Context(), r.user, id))
	again := r.send(r.doc("a", time.Hour, r.run(1, `"catches":10`), r.run(3, `"catches":10`)))
	assert.Equal(t, RecordingResult{Skipped: 2}, again)
	assert.Empty(t, must.OK(sessions.List(t.Context(), r.user))(t))
}

func TestImportRecording_NoRuns(t *testing.T) {
	r := newRecordingTest(t)
	assert.Equal(t, RecordingResult{}, r.send(r.doc("a", time.Minute)))
	assert.Empty(t, must.OK(r.q.ListPracticeSessionsByUser(t.Context(), r.user))(t))
}

func TestImportRecording_Plan(t *testing.T) {
	r := newRecordingTest(t)
	plans := NewPlanService(r.s.db, r.q, r.tricks)
	plan := must.OK(plans.Create(t.Context(), r.user, newTestUUID(t), nil, nil, nil))(t)

	doc := r.doc("a", time.Hour, r.run(1, `"catches":10`))
	doc.PlanID = plan.ID.String()
	assert.Equal(t, plan.ID, r.send(doc).SessionID)
	assert.Equal(t, dbgen.SessionStatusDone, r.session(plan.ID).Status)
	assert.Equal(t, 1, r.send(doc).Skipped)

	// Practised before, somebody else's, gone, or never one of ours: the
	// session gets its own.
	theirs := must.OK(plans.Create(t.Context(), createTestUser(t, r.q).ID, newTestUUID(t), nil, nil, nil))(t)
	for i, ref := range []string{plan.ID.String(), theirs.ID.String(), newTestUUID(t).String(), "plan-7"} {
		doc := r.doc(fmt.Sprintf("b%d", i), time.Hour, r.run(1, `"catches":10`))
		doc.PlanID = ref
		got := r.send(doc)
		assert.Equal(t, 1, got.Added)
		assert.NotEqual(t, ref, got.SessionID.String())
	}
	assert.Equal(t, dbgen.SessionStatusPlanned, r.session(theirs.ID).Status)
}

func TestImportRecording_NewBestAsksFirst(t *testing.T) {
	r := newRecordingTest(t)
	best := func() *float64 {
		rows := must.OK(r.q.ListTrickBests(t.Context(), dbgen.ListTrickBestsParams{UserID: r.user, TrickIds: []pgtype.UUID{r.trick.ID}}))(t)
		for _, b := range rows {
			if b.Metric == dbgen.MetricCatches {
				return numericToFloat64(b.Best)
			}
		}
		return nil
	}
	fifty := 50.0
	must.OK(r.logs.Create(t.Context(), r.user, CreateLogParams{
		ID: newTestUUID(t), TrickID: r.trick.ID, Metric: dbgen.MetricCatches, Grain: dbgen.GrainObservation, Attempts: 1,
		SumValue: &fifty, MaxValue: &fifty, MinValue: &fifty, PerformedAt: r.start.Add(-time.Hour),
	}))(t)
	id := r.send(r.doc("a", time.Hour,
		r.run(1, `"catches":40,"seconds":12`), r.run(2, `"catches":60,"seconds":18`), r.run(3, `"catches":70,"seconds":21`), r.run(4, `"catches":65`),
	)).SessionID
	logs := r.sessionLogs(id)
	unconfirmed := func() (runs []int) {
		for i, l := range r.sessionLogs(id) {
			if l.BestUnconfirmed {
				runs = append(runs, i+1)
			}
		}
		return runs
	}
	assert.Equal(t, []int{2, 3, 4}, unconfirmed())
	assert.InDelta(t, 50, *best(), 0)
	stats := must.OK(r.q.TrickStats(t.Context(), dbgen.TrickStatsParams{TrickID: r.trick.ID, UserID: r.user}))(t)
	assert.InDelta(t, 285, *numericToFloat64(stats[0].TotalValue), 0, "the total has them")

	// Nobody but the juggler.
	_, err := r.s.ConfirmBest(t.Context(), createTestUser(t, r.q).ID, logs[2].ID)
	require.ErrorIs(t, err, ErrForbidden)

	// The highest one stands for the lower ones.
	assert.Len(t, must.OK(r.s.ConfirmBest(t.Context(), r.user, logs[2].ID))(t), 3)
	assert.Empty(t, unconfirmed())
	assert.InDelta(t, 70, *best(), 0)
	assert.Empty(t, must.OK(r.s.ConfirmBest(t.Context(), r.user, logs[2].ID))(t))

	// A count corrected by hand needs no confirming.
	id = r.send(r.doc("b", time.Hour, r.run(1, `"catches":90`))).SessionID
	assert.Equal(t, []int{1}, unconfirmed())
	value := 88.0
	must.OK(r.logs.Update(t.Context(), r.user, r.sessionLogs(id)[0].ID, UpdateLogParams{
		Attempts: 1, SumValue: &value, MaxValue: &value, MinValue: &value, PerformedAt: r.start,
	}))(t)
	assert.Empty(t, unconfirmed())
	assert.InDelta(t, 88, *best(), 0)
}

// A trick is graded once per session. Read without the run that awaits
// confirming, this one would be graded a miss.
func TestImportRecording_GradesAfterConfirming(t *testing.T) {
	r := newRecordingTest(t)
	reviews := NewReviewService(r.s.db, r.q, r.tricks)
	criteria := NewCriterionService(r.q, r.tricks)
	must.OK(criteria.Set(t.Context(), r.user, newTestUUID(t), r.trick.ID, Bar{
		Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatBest, Comparator: dbgen.ComparatorGte, Target: 40,
	}))(t)
	graded := func() []dbgen.TrickReviewEvent {
		return must.OK(reviews.Get(t.Context(), r.user, r.trick.ID, 10))(t).Events
	}
	id := r.send(r.doc("a", time.Hour, r.run(1, `"catches":60`))).SessionID
	assert.Empty(t, graded())
	must.OK(r.s.ConfirmBest(t.Context(), r.user, r.sessionLogs(id)[0].ID))(t)
	events := graded()
	require.Len(t, events, 1)
	assert.InDelta(t, 60, *numericToFloat64(events[0].Achieved), 0)

	// The first piece of a session is not the time to grade it.
	r.send(r.doc("b", 0, r.run(1, `"catches":20`)))
	assert.Len(t, graded(), 1)
	r.send(r.doc("b", time.Hour, r.run(2, `"catches":45`)))
	events = graded()
	require.Len(t, events, 2)

	// Nor is it when the juggler confirms a run of that piece.
	id = r.send(r.doc("c", 0, r.run(1, `"catches":70`))).SessionID
	must.OK(r.s.ConfirmBest(t.Context(), r.user, r.sessionLogs(id)[0].ID))(t)
	assert.Len(t, graded(), 2)
	r.send(r.doc("c", time.Hour))
	assert.Len(t, graded(), 3)

	// Confirming a best confirms the lower ones of other sessions, which are
	// graded then too.
	r.send(r.doc("d", time.Hour, r.run(1, `"catches":80`)))
	id = r.send(r.doc("e", time.Hour, r.run(2, `"catches":90`))).SessionID
	assert.Len(t, graded(), 3)
	must.OK(r.s.ConfirmBest(t.Context(), r.user, r.sessionLogs(id)[0].ID))(t)
	events = graded()
	require.Len(t, events, 5)
	assert.InDelta(t, 90, *numericToFloat64(events[0].Achieved), 0, "the later session comes last")
}

func TestImportRecording_TooManyUnsorted(t *testing.T) {
	r := newRecordingTest(t)
	id := r.send(r.doc("a", time.Hour, `{"n":1,"seconds":3}`)).SessionID
	_, err := r.s.db.(*pgxpool.Pool).Exec(t.Context(), `INSERT INTO recorded_run (session_id, n, performed_at, seconds)
		SELECT $1, n, now(), 3 FROM generate_series(2, $2::int) n`, id, limits.UnsortedRuns)
	require.NoError(t, err)
	_, err = r.s.Import(t.Context(), r.user, r.doc("b", time.Hour, `{"n":1,"seconds":3}`))
	require.ErrorAs(t, err, &limits.StorageError{})
	assert.Equal(t, 1, r.send(r.doc("b", time.Hour, r.run(1, `"catches":10`))).Added, "a run of a known trick is no such run")
}

func TestUnsortedRuns(t *testing.T) {
	r := newRecordingTest(t)
	mess := must.OK(r.tricks.Create(t.Context(), r.user, newTestUUID(t), TrickFields{Name: new("Mills Mess"), Siteswap: "3"}))(t)
	doc := r.doc("a", time.Hour,
		`{"n":1,"seconds":10,"name":"Mills mess","siteswap":"3"}`,
		`{"n":2,"handCatches":20,"siteswap":"414"}`,
		`{"n":3,"seconds":5,"props":3,"propType":"ball"}`,
		`{"n":4,"seconds":6,"props":3,"propType":"club"}`,
		`{"n":5,"seconds":7,"props":3,"propType":"ball"}`,
		`{"n":6,"seconds":7,"trickId":"somebody-elses"}`,
	)
	got := r.send(doc)
	assert.Equal(t, 6, got.Unsorted)
	assert.Empty(t, r.sessionLogs(got.SessionID))

	groups := must.OK(r.s.Unsorted(t.Context(), r.user))(t)
	require.Len(t, groups, 5)
	require.NotNil(t, groups[0].Suggestion)
	assert.Equal(t, mess.ID, groups[0].Suggestion.ID, "by its name, not by its siteswap")
	require.NotNil(t, groups[1].Suggestion)
	assert.Equal(t, r.trick.ID, groups[1].Suggestion.ID, "414 is a rotation of 441")
	assert.Nil(t, groups[2].Suggestion)
	assert.Len(t, groups[2].Runs, 2)
	assert.Equal(t, "club", groups[3].PropType)

	// The session holds practice, so it cannot be deleted.
	sessions := NewPracticeSessionService(r.s.db, r.q)
	require.ErrorIs(t, sessions.Delete(t.Context(), r.user, got.SessionID), ErrSessionNotEmpty)

	other := createTestUser(t, r.q)
	_, err := r.s.Sort(t.Context(), other.ID, got.SessionID, []int64{2}, r.trick.ID)
	require.ErrorIs(t, err, ErrForbidden)
	logs := must.OK(r.s.Sort(t.Context(), r.user, got.SessionID, []int64{2}, r.trick.ID))(t)
	require.Len(t, logs, 1)
	assert.InDelta(t, 40, *numericToFloat64(logs[0].SumValue), 0)
	assert.True(t, logs[0].BestUnconfirmed)
	assert.Empty(t, must.OK(r.s.Sort(t.Context(), r.user, got.SessionID, []int64{2}, r.trick.ID))(t), "sorted once")

	require.NoError(t, r.s.Discard(t.Context(), r.user, got.SessionID, []int64{3, 5}))
	assert.Len(t, must.OK(r.s.Unsorted(t.Context(), r.user))(t), 3)
	assert.Equal(t, 6, r.send(doc).Skipped)
	assert.Len(t, must.OK(r.s.Unsorted(t.Context(), r.user))(t), 3)
}

// A session takes no single run next to a summary of the same trick, which
// must not keep the watch from sending the rest.
func TestImportRecording_NextToASummary(t *testing.T) {
	r := newRecordingTest(t)
	id := r.send(r.doc("a", 0, `{"n":1,"seconds":10}`)).SessionID
	sum, top := 100.0, 30.0
	must.OK(r.logs.Create(t.Context(), r.user, CreateLogParams{
		ID: newTestUUID(t), SessionID: id, TrickID: r.trick.ID, Metric: dbgen.MetricCatches, Grain: dbgen.GrainSummary,
		Attempts: 5, SumValue: &sum, MaxValue: &top, PerformedAt: r.start,
	}))(t)
	got := r.send(r.doc("a", time.Hour, r.run(2, `"catches":10`)))
	assert.Equal(t, RecordingResult{SessionID: id, Added: 1, Unsorted: 1}, got)
	_, err := r.s.Sort(t.Context(), r.user, id, []int64{2}, r.trick.ID)
	require.ErrorIs(t, err, ErrLogConflict)
}

func TestImportRecording_MergedTrick(t *testing.T) {
	r := newRecordingTest(t)
	target := must.OK(r.tricks.Create(t.Context(), r.user, newTestUUID(t), named("The one")))(t)
	must.OK(r.tricks.Merge(t.Context(), r.user, target.ID, []pgtype.UUID{r.trick.ID}, named("The one")))(t)
	id := r.send(r.doc("a", time.Hour, r.run(1, `"catches":10`))).SessionID
	logs := r.sessionLogs(id)
	require.Len(t, logs, 1)
	assert.Equal(t, target.ID, logs[0].TrickID)
}

func TestImportRecording_File(t *testing.T) {
	r := newRecordingTest(t)
	runs := []string{}
	for n := range 2 * MaxUploadedRuns {
		runs = append(runs, fmt.Sprintf(`{"n":%d,"seconds":4,"at":%d}`, n+1, n*10))
	}
	got := must.OK(r.s.ImportFile(context.Background(), r.user, r.doc("a", 0, runs...)))(t)
	assert.Equal(t, 2*MaxUploadedRuns, got.Added)
	session := r.session(got.SessionID)
	assert.True(t, session.RecorderEndedAt.Valid, "a file has all of it")
	assert.WithinDuration(t, r.start.Add(994*time.Second), session.EndedAt.Time, 0)
}
