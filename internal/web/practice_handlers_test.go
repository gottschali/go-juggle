package web

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

// These tests run the practice routes against fake services, so they
// cover what the web layer decides (which service call a request makes,
// with what, and what it answers) without a database.

const (
	testSession = "Cookie: session=valid"
	testTrick   = "01935f3b-7c4a-7def-8123-0123456789ab"
	testLog     = "01935f3b-7c4a-7def-8123-0123456789ac"
	// A v4 id, which a create request may not mint.
	testV4 = "7f3a9c12-5e8d-4b1a-9c30-1f2e4d6a8b90"
)

var testUser = mustID("01935f3b-7c4a-7def-8123-00000000000a")

func mustID(s string) pgtype.UUID {
	var id ID
	if err := id.UnmarshalText([]byte(s)); err != nil {
		panic(err)
	}
	return id.UUID()
}

// fakeAuth takes the one session cookie testSession sends.
type fakeAuth struct{}

func (fakeAuth) Authenticate(_ context.Context, token string) (dbgen.User, error) {
	if token != "valid" {
		return dbgen.User{}, errors.New("no such session")
	}
	return dbgen.User{ID: testUser}, nil
}

// fakeSessions is the session service; no route under test reaches it.
// A call would be to the nil interface's method and panic.
type fakeSessions struct{ practiceSessions }

// logsCall is one call to the log service: which method, and what with.
type logsCall struct {
	method        string
	owner         pgtype.UUID
	id            pgtype.UUID // the trick, the log, or beforeId
	after, before time.Time
	limit         int32
	create        *service.CreateLogParams
}

// fakeLogs records each call and answers it with no logs, or err.
type fakeLogs struct {
	practiceLogs
	err   error
	calls []logsCall
}

func (f *fakeLogs) ListByUser(_ context.Context, owner pgtype.UUID, before time.Time, beforeID pgtype.UUID, limit int32) ([]dbgen.PracticeLog, error) {
	f.calls = append(f.calls, logsCall{method: "ListByUser", owner: owner, id: beforeID, before: before, limit: limit})
	return nil, f.err
}

func (f *fakeLogs) ListSessionless(_ context.Context, owner pgtype.UUID, after, before time.Time, limit int32) ([]dbgen.PracticeLog, error) {
	f.calls = append(f.calls, logsCall{method: "ListSessionless", owner: owner, after: after, before: before, limit: limit})
	return nil, f.err
}

func (f *fakeLogs) ListByTrick(_ context.Context, owner, trickID pgtype.UUID, limit int32) ([]dbgen.PracticeLog, error) {
	f.calls = append(f.calls, logsCall{method: "ListByTrick", owner: owner, id: trickID, limit: limit})
	return nil, f.err
}

func (f *fakeLogs) Create(_ context.Context, owner pgtype.UUID, p service.CreateLogParams) (dbgen.PracticeLog, error) {
	f.calls = append(f.calls, logsCall{method: "Create", owner: owner, id: p.ID, create: &p})
	return dbgen.PracticeLog{ID: p.ID, TrickID: p.TrickID, SessionID: p.SessionID, Metric: p.Metric, Grain: p.Grain}, f.err
}

func (f *fakeLogs) Delete(_ context.Context, owner, id pgtype.UUID) error {
	f.calls = append(f.calls, logsCall{method: "Delete", owner: owner, id: id})
	return f.err
}

func newPracticeAPI(t *testing.T, logs *fakeLogs) humatest.TestAPI {
	t.Helper()
	_, api := humatest.New(t, huma.DefaultConfig("test", "1"))
	registerPracticeRoutes(api, fakeSessions{}, logs, fakeAuth{})
	return api
}

// TestPracticeLogRoutes covers how each log route reads its request: the
// service call it makes, the defaults it fills in, and the requests it
// turns away before calling anything.
func TestPracticeLogRoutes(t *testing.T) {
	var (
		before = time.Date(2026, 10, 1, 12, 0, 0, 0, time.UTC)
		after  = time.Date(2026, 9, 1, 12, 0, 0, 0, time.UTC)
		// soon stands for the default bound, a day from now.
		soon = time.Now().Add(24 * time.Hour)
	)
	for _, tc := range []struct {
		name    string
		method  string
		path    string
		body    any
		noAuth  bool
		err     error // what the service answers
		status  int
		call    *logsCall // the service call the request makes; nil for none
		problem string    // where a rejected request went wrong, as huma names it
	}{
		{
			name: "every log, first page", method: http.MethodGet, path: "/practice-logs",
			status: http.StatusOK,
			call:   &logsCall{method: "ListByUser", before: soon, limit: 50},
		},
		{
			name: "every log, next page", method: http.MethodGet,
			path:   "/practice-logs?before=2026-10-01T12:00:00Z&beforeId=" + testLog + "&limit=10",
			status: http.StatusOK,
			call:   &logsCall{method: "ListByUser", id: mustID(testLog), before: before, limit: 10},
		},
		{
			name: "beforeId without before", method: http.MethodGet, path: "/practice-logs?beforeId=" + testLog,
			status: http.StatusUnprocessableEntity, problem: "query.beforeId",
		},
		{
			name: "trickId moved to the trick's own route", method: http.MethodGet, path: "/practice-logs?trickId=" + testTrick,
			status: http.StatusUnprocessableEntity, problem: "query.trickId",
		},
		{
			name: "sessionless moved to its own route", method: http.MethodGet, path: "/practice-logs?sessionless=true",
			status: http.StatusUnprocessableEntity, problem: "query.sessionless",
		},
		{
			name: "before that is not a time", method: http.MethodGet, path: "/practice-logs?before=yesterday",
			status: http.StatusUnprocessableEntity, problem: "query.before",
		},
		{
			name: "limit out of range", method: http.MethodGet, path: "/practice-logs?limit=501",
			status: http.StatusUnprocessableEntity, problem: "query.limit",
		},
		{
			name: "sessionless logs in a range", method: http.MethodGet,
			path:   "/practice-logs/sessionless?after=2026-09-01T12:00:00Z&before=2026-10-01T12:00:00Z",
			status: http.StatusOK,
			call:   &logsCall{method: "ListSessionless", after: after, before: before, limit: 50},
		},
		{
			name: "sessionless logs, open-ended", method: http.MethodGet, path: "/practice-logs/sessionless",
			status: http.StatusOK,
			call:   &logsCall{method: "ListSessionless", before: soon, limit: 50},
		},
		{
			name: "sessionless range the wrong way round", method: http.MethodGet,
			path:   "/practice-logs/sessionless?after=2026-10-01T12:00:00Z&before=2026-09-01T12:00:00Z",
			status: http.StatusUnprocessableEntity, problem: "query.after",
		},
		{
			name: "a trick's logs", method: http.MethodGet, path: "/tricks/" + testTrick + "/logs?limit=20",
			status: http.StatusOK,
			call:   &logsCall{method: "ListByTrick", id: mustID(testTrick), limit: 20},
		},
		{
			name: "a trick that is not there", method: http.MethodGet, path: "/tricks/" + testTrick + "/logs",
			err: service.ErrNotFound, status: http.StatusNotFound,
			call: &logsCall{method: "ListByTrick", id: mustID(testTrick), limit: 50},
		},
		{
			name: "a trick id that is not a uuid", method: http.MethodGet, path: "/tricks/up-next/logs",
			status: http.StatusUnprocessableEntity, problem: "path.id",
		},
		{
			name: "signed out", method: http.MethodGet, path: "/practice-logs", noAuth: true,
			status: http.StatusUnauthorized,
		},
		{
			name: "a log", method: http.MethodPost, path: "/practice-logs",
			body: map[string]any{
				"id": testLog, "trickId": testTrick, "metric": "catches", "grain": "observation",
				"attempts": 1, "maxValue": 20, "performedAt": "2026-10-01T12:00:00Z",
			},
			status: http.StatusCreated,
			call:   &logsCall{method: "Create", id: mustID(testLog)},
		},
		{
			name: "a log with a v4 id", method: http.MethodPost, path: "/practice-logs",
			body: map[string]any{
				"id": testV4, "trickId": testTrick, "metric": "catches", "grain": "observation",
				"attempts": 1, "performedAt": "2026-10-01T12:00:00Z",
			},
			status: http.StatusUnprocessableEntity, problem: "body.id",
		},
		{
			name: "a log at no time", method: http.MethodPost, path: "/practice-logs",
			body: map[string]any{
				"id": testLog, "trickId": testTrick, "metric": "catches", "grain": "observation",
				"attempts": 1, "performedAt": "today",
			},
			status: http.StatusUnprocessableEntity, problem: "body.performedAt",
		},
		{
			name: "a log the service refuses", method: http.MethodPost, path: "/practice-logs",
			body: map[string]any{
				"id": testLog, "trickId": testTrick, "metric": "catches", "grain": "observation",
				"attempts": 1, "performedAt": "2026-10-01T12:00:00Z",
			},
			err: service.ErrSessionEnded, status: http.StatusConflict,
			call: &logsCall{method: "Create", id: mustID(testLog)},
		},
		{
			name: "deleting a log", method: http.MethodDelete, path: "/practice-logs/" + testLog,
			status: http.StatusNoContent,
			call:   &logsCall{method: "Delete", id: mustID(testLog)},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			logs := &fakeLogs{err: tc.err}
			api := newPracticeAPI(t, logs)
			args := []any{}
			if !tc.noAuth {
				args = append(args, testSession)
			}
			if tc.body != nil {
				args = append(args, tc.body)
			}
			resp := api.Do(tc.method, tc.path, args...)
			body := resp.Body.String()

			require.Equal(t, tc.status, resp.Code, "status = %d, want %d: %s", resp.Code, tc.status, body)
			if tc.problem != "" {
				var problem huma.ErrorModel
				require.NoError(t, json.Unmarshal([]byte(body), &problem))
				var where []string
				for _, d := range problem.Errors {
					where = append(where, d.Location)
				}
				assert.Contains(t, strings.Join(where, " "), tc.problem, "errors are at %v, want one at %s: %s", where, tc.problem, body)
			}

			switch {
			case tc.call == nil && len(logs.calls) > 0:
				t.Errorf("called %+v, want no call", logs.calls)
			case tc.call != nil && len(logs.calls) != 1:
				t.Fatalf("calls = %+v, want one %s", logs.calls, tc.call.method)
			case tc.call != nil:
				got, want := logs.calls[0], *tc.call
				assert.Equal(t, want.method, got.method, "called %s(id %v, limit %d), want %s(id %v, limit %d)", got.method, got.id, got.limit, want.method, want.id, want.limit)
				assert.Equal(t, want.id, got.id, "called %s(id %v, limit %d), want %s(id %v, limit %d)", got.method, got.id, got.limit, want.method, want.id, want.limit)
				assert.Equal(t, want.limit, got.limit, "called %s(id %v, limit %d), want %s(id %v, limit %d)", got.method, got.id, got.limit, want.method, want.id, want.limit)
				assert.Equal(t, testUser, got.owner)
				// A default bound is a day from when the request ran, not
				// from when the case was written down.
				for _, b := range []struct {
					name      string
					got, want time.Time
				}{{"after", got.after, want.after}, {"before", got.before, want.before}} {
					d := b.got.Sub(b.want).Abs()
					assert.LessOrEqual(t, d, time.Minute, "%s = %v, want %v", b.name, b.got, b.want)
				}
			}
		})
	}
}

// TestCreateLogReadsTheBody checks a create request's fields reach the
// service parsed: ids, the time, and the absent session as none.
func TestCreateLogReadsTheBody(t *testing.T) {
	logs := &fakeLogs{}
	resp := newPracticeAPI(t, logs).Post("/practice-logs", testSession, map[string]any{
		"id": testLog, "trickId": testTrick, "metric": "duration", "grain": "summary",
		"attempts": 3, "sumValue": 90, "performedAt": "2026-10-01T14:00:00+02:00", "side": "left",
	})
	require.Equal(t, http.StatusCreated, resp.Code, "status = %d: %s", resp.Code, resp.Body.String())
	p := logs.calls[0].create
	assert.Equal(t, mustID(testTrick), p.TrickID, "trick %v, session %v; want %s and none", p.TrickID, p.SessionID, testTrick)
	assert.False(t, p.SessionID.Valid, "trick %v, session %v; want %s and none", p.TrickID, p.SessionID, testTrick)
	want := time.Date(2026, 10, 1, 12, 0, 0, 0, time.UTC)
	assert.True(t, p.PerformedAt.Equal(want))
	assert.Equal(t, dbgen.MetricDuration, p.Metric)
	assert.EqualValues(t, 3, p.Attempts)
	assert.InDelta(t, 90, *p.SumValue, 1e-9)
	assert.Equal(t, dbgen.HandSideLeft, p.Side.HandSide)
	// The body renders the log the service returned, its absent session
	// as null.
	var body map[string]any
	require.NoError(t, json.Unmarshal(resp.Body.Bytes(), &body))
	assert.Equal(t, testLog, body["id"])
	assert.Nil(t, body["sessionId"])
}

// TestCurrentUserWithoutAuthPanics checks the wiring mistake currentUser
// guards against is loud: a handler that reads the user on a route with
// no requireAuth.
func TestCurrentUserWithoutAuthPanics(t *testing.T) {
	defer func() {
		assert.NotNil(t, recover(), "currentUser returned without a user in the context")
	}()
	currentUser(context.Background())
}
