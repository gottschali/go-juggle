package web

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/limits"
	"github.com/gottschali/go-juggle/internal/service"
)

// deviceFakes stands in for the services behind the device and the recording
// routes. Each call is recorded; err is what every one answers with.
type deviceFakes struct {
	callLog
	err error
}

func (f *deviceFakes) StartPairing(_ context.Context, name string) (service.Pairing, error) {
	f.record("StartPairing", name)
	return service.Pairing{DeviceCode: "secret", UserCode: "BCDF-GHJK"}, f.err
}

func (f *deviceFakes) Waiting(_ context.Context, code string) (string, error) {
	f.record("Waiting", code)
	return "Juggle Watch", f.err
}

func (f *deviceFakes) Answer(_ context.Context, _ pgtype.UUID, code string, allow bool) error {
	f.record("Answer", code, allow)
	return f.err
}

func (f *deviceFakes) Token(_ context.Context, code string) (service.DeviceToken, error) {
	f.record("Token", code)
	return service.DeviceToken{Token: "gj_token"}, f.err
}

func (f *deviceFakes) Authenticate(_ context.Context, token string) (dbgen.User, error) {
	switch token {
	case "gj_good":
		return dbgen.User{ID: testUser}, nil
	case "gj_boom":
		return dbgen.User{}, errBoom
	}
	return dbgen.User{}, service.ErrUnauthenticated
}

func (f *deviceFakes) List(context.Context, pgtype.UUID) ([]dbgen.Device, error) {
	f.record("List")
	return []dbgen.Device{{ID: mustID(testItem), Name: "Juggle Watch"}}, f.err
}

func (f *deviceFakes) Remove(_ context.Context, _, id pgtype.UUID) error {
	f.record("Remove", id)
	return f.err
}

func (f *deviceFakes) WatchDocument(context.Context, pgtype.UUID) (service.PlanDocument, error) {
	f.record("WatchDocument")
	return service.PlanDocument{Version: 1, Tricks: []service.DocumentTrick{}}, f.err
}

func (f *deviceFakes) Import(_ context.Context, _ pgtype.UUID, r service.Recording) (service.RecordingResult, error) {
	f.record("Import", r.ID, len(r.Runs))
	return service.RecordingResult{SessionID: mustID(testList), Added: len(r.Runs)}, f.err
}

func (f *deviceFakes) ImportFile(_ context.Context, _ pgtype.UUID, r service.Recording) (service.RecordingResult, error) {
	f.record("ImportFile", r.ID, len(r.Runs))
	return service.RecordingResult{SessionID: mustID(testList), Added: len(r.Runs)}, f.err
}

func (f *deviceFakes) Unsorted(context.Context, pgtype.UUID) ([]service.UnsortedRuns, error) {
	f.record("Unsorted")
	return []service.UnsortedRuns{{SessionID: mustID(testList), Name: "Other", PropType: "club", Runs: []dbgen.RecordedRun{{N: 4}}}}, f.err
}

func (f *deviceFakes) Sort(_ context.Context, _, session pgtype.UUID, numbers []int64, trick pgtype.UUID) ([]dbgen.PracticeLog, error) {
	f.record("Sort", session, numbers, trick)
	return []dbgen.PracticeLog{{ID: mustID(testLog)}}, f.err
}

func (f *deviceFakes) Discard(_ context.Context, _, session pgtype.UUID, numbers []int64) error {
	f.record("Discard", session, numbers)
	return f.err
}

func (f *deviceFakes) ConfirmBest(_ context.Context, _, log pgtype.UUID) ([]dbgen.PracticeLog, error) {
	f.record("ConfirmBest", log)
	return []dbgen.PracticeLog{}, f.err
}

func newDeviceAPI(t *testing.T, f *deviceFakes) humatest.TestAPI {
	return newTestAPI(t, func(api huma.API) {
		registerDeviceRoutes(api, f, f, f, fakeAuth{}, "https://juggle.test")
		registerRecordingRoutes(api, f, fakeAuth{})
	})
}

func sessionDoc(runs int) map[string]any {
	list := []any{}
	for n := range runs {
		list = append(list, map[string]any{"n": n + 1, "seconds": 3})
	}
	return map[string]any{"version": 1, "id": "s1", "startedAt": "2026-12-27T18:05:00+01:00", "runs": list}
}

// What the juggler does, signed in.
func TestDeviceAndRecordingRoutes(t *testing.T) {
	const get, post, del = http.MethodGet, http.MethodPost, http.MethodDelete
	runs := "/practice-sessions/" + testList + "/unsorted-runs"
	sorted := map[string]any{"runs": []int{4, 5}, "trickId": testTrick}
	for _, tc := range []struct {
		routeCase
		err error
	}{
		{name: "looking at a code", method: get, path: "/device-pairings/BCDF-GHJK", status: 200, calls: []string{"Waiting BCDF-GHJK"}},
		{name: "a code nobody waits with", method: get, path: "/device-pairings/BCDF-GHJK", status: 404, calls: []string{"Waiting BCDF-GHJK"}, err: service.ErrPairingUnknown},
		{name: "looking signed out", method: get, path: "/device-pairings/BCDF-GHJK", noAuth: true, status: 401},
		{name: "allowing", method: post, path: "/device-pairings/BCDF-GHJK", body: map[string]any{"allow": true}, status: 204, calls: []string{"Answer BCDF-GHJK true"}},
		{name: "refusing", method: post, path: "/device-pairings/BCDF-GHJK", body: map[string]any{"allow": false}, status: 204, calls: []string{"Answer BCDF-GHJK false"}},
		{name: "answering neither", method: post, path: "/device-pairings/BCDF-GHJK", body: map[string]any{}, status: 422, problem: wholeBody},
		{name: "allowing signed out", method: post, path: "/device-pairings/BCDF-GHJK", body: map[string]any{"allow": true}, noAuth: true, status: 401},
		{name: "listing devices", method: get, path: "/devices", status: 200, calls: []string{"List"}},
		{name: "removing a device", method: del, path: "/devices/" + testItem, status: 204, calls: []string{"Remove " + testItem}},
		{name: "removing another's device", method: del, path: "/devices/" + testItem, status: 404, calls: []string{"Remove " + testItem}, err: service.ErrNotFound},

		{name: "importing a file", method: post, path: "/import/open-juggling-log", body: sessionDoc(60), status: 200, calls: []string{"ImportFile s1 60"}},
		{name: "importing something else", method: post, path: "/import/open-juggling-log", body: map[string]any{"hello": 1}, status: 422},
		{name: "importing signed out", method: post, path: "/import/open-juggling-log", body: sessionDoc(1), noAuth: true, status: 401},
		{name: "listing unsorted runs", method: get, path: "/unsorted-runs", status: 200, calls: []string{"Unsorted"}},
		{name: "sorting runs", method: post, path: runs + "/sort", body: sorted, status: 200, calls: []string{"Sort " + testList + " [4 5] " + testTrick}},
		{name: "sorting next to a summary", method: post, path: runs + "/sort", body: sorted, status: 409, calls: []string{"Sort " + testList + " [4 5] " + testTrick}, err: service.ErrLogConflict},
		{name: "sorting no runs", method: post, path: runs + "/sort", body: map[string]any{"runs": []int{}, "trickId": testTrick}, status: 422, problem: "body.runs"},
		{name: "discarding runs", method: post, path: runs + "/discard", body: map[string]any{"runs": []int{4}}, status: 204, calls: []string{"Discard " + testList + " [4]"}},
		{name: "confirming a best", method: post, path: "/practice-logs/" + testLog + "/confirm-best", status: 200, calls: []string{"ConfirmBest " + testLog}},

		// A login is no device.
		{name: "a session cookie for the plan", method: get, path: "/devices/plan", status: 401},
		{name: "a session cookie for sending", method: post, path: "/devices/sessions", body: sessionDoc(1), status: 401},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &deviceFakes{err: tc.err}
			tc.run(t, newDeviceAPI(t, f))
			assert.Equal(t, tc.calls, f.calls)
		})
	}
}

// What the watch does. Every answer is a JSON object as application/json, so
// that a watch gets to see its status.
func TestRecorderRoutes(t *testing.T) {
	const (
		form  = "Content-Type: application/x-www-form-urlencoded"
		grant = "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Adevice_code&device_code=secret"
		good  = "Authorization: Bearer gj_good"
	)
	big := sessionDoc(51)
	for _, tc := range []struct {
		name, method, path string
		header             string
		body               any
		err                error
		status             int
		answer             string // the error code or a part of the answer
		calls              []string
	}{
		{name: "asking to be paired", method: "POST", path: "/devices/code", header: form, body: strings.NewReader("client_id=Juggle+Watch"),
			status: 200, answer: `"verification_uri_complete":"https://juggle.test/pair?user_code=BCDF-GHJK"`, calls: []string{"StartPairing Juggle Watch"}},
		{name: "asking as JSON", method: "POST", path: "/devices/code", body: map[string]any{"client_id": "Juggle Watch"}, status: 200, calls: []string{"StartPairing Juggle Watch"}},
		{name: "asking without a name", method: "POST", path: "/devices/code", header: form, body: strings.NewReader("client_id="), err: service.ErrInvalidDeviceName,
			status: 400, answer: `"error":"invalid_request"`, calls: []string{"StartPairing "}},
		{name: "asking with nonsense", method: "POST", path: "/devices/code", header: "Content-Type: application/json", body: strings.NewReader("["), status: 400, answer: `"error":"invalid_request"`},

		{name: "a token", method: "POST", path: "/devices/token", header: form, body: strings.NewReader(grant), status: 200, answer: `"access_token":"gj_token","token_type":"Bearer","account":"`, calls: []string{"Token secret"}},
		{name: "a token too early", method: "POST", path: "/devices/token", header: form, body: strings.NewReader(grant), err: service.ErrPairingPending, status: 400, answer: `"error":"authorization_pending"`, calls: []string{"Token secret"}},
		{name: "a token refused", method: "POST", path: "/devices/token", header: form, body: strings.NewReader(grant), err: service.ErrPairingRefused, status: 400, answer: `"error":"access_denied"`, calls: []string{"Token secret"}},
		{name: "a token too late", method: "POST", path: "/devices/token", header: form, body: strings.NewReader(grant), err: service.ErrPairingExpired, status: 400, answer: `"error":"expired_token"`, calls: []string{"Token secret"}},
		{name: "a token of another kind", method: "POST", path: "/devices/token", header: form, body: strings.NewReader("grant_type=password"), status: 400, answer: `"error":"unsupported_grant_type"`},
		{name: "a token while the database is down", method: "POST", path: "/devices/token", header: form, body: strings.NewReader(grant), err: errBoom, status: 500, calls: []string{"Token secret"}},

		{name: "the plan", method: "GET", path: "/devices/plan", header: good, status: 200, answer: `"version":1`, calls: []string{"WatchDocument"}},
		{name: "the plan after it was removed", method: "GET", path: "/devices/plan", header: "Authorization: Bearer gj_removed", status: 401},
		{name: "the plan without a token", method: "GET", path: "/devices/plan", header: "Accept: application/json", status: 401},
		{name: "the plan while the database is down", method: "GET", path: "/devices/plan", header: "Authorization: Bearer gj_boom", status: 500},

		{name: "a session", method: "POST", path: "/devices/sessions", header: good, body: sessionDoc(50), status: 200, answer: `"added":50`, calls: []string{"Import s1 50"}},
		{name: "too many runs", method: "POST", path: "/devices/sessions", header: good, body: big, status: 422, answer: "at most 50 runs"},
		{name: "a session that is none", method: "POST", path: "/devices/sessions", header: good, body: map[string]any{"version": 1}, status: 422},
		{name: "a session cut off", method: "POST", path: "/devices/sessions", header: good, body: strings.NewReader(`{"version":1,`), status: 400},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &deviceFakes{err: tc.err}
			args := []any{}
			if tc.header != "" {
				args = append(args, tc.header)
			}
			if tc.body != nil {
				args = append(args, tc.body)
			}
			resp := newDeviceAPI(t, f).Do(tc.method, tc.path, args...)
			body := resp.Body.String()
			require.Equal(t, tc.status, resp.Code, body)
			assert.Equal(t, tc.calls, f.calls)
			assert.Contains(t, body, tc.answer)
			assert.Equal(t, "application/json", resp.Header().Get("Content-Type"))
			var object map[string]any
			require.NoError(t, json.Unmarshal([]byte(body), &object), body)
		})
	}
}

func TestPairingCodesAreHardToGuess(t *testing.T) {
	f := &deviceFakes{}
	api := newDeviceAPI(t, f)
	for range 2 * limits.WrongPairingCodes {
		require.Equal(t, 200, api.Get("/device-pairings/BCDF-GHJK", testSession).Code, "right ones don't count")
	}
	f.err = service.ErrPairingUnknown
	for i := range limits.WrongPairingCodes {
		require.Equal(t, 404, api.Get(fmt.Sprintf("/device-pairings/BCDF-%d", i), testSession).Code)
	}
	assert.Equal(t, 429, api.Get("/device-pairings/BCDF-GHJK", testSession).Code)
	assert.Equal(t, 429, api.Post("/device-pairings/BCDF-GHJK", testSession, map[string]any{"allow": true}).Code)
}

func TestDiscovery(t *testing.T) {
	w := httptest.NewRecorder()
	serveDiscovery("https://juggle.test")(w, httptest.NewRequest(http.MethodGet, discoveryPath, nil))
	assert.Equal(t, "application/json", w.Header().Get("Content-Type"))
	assert.JSONEq(t, `{
		"version": 1,
		"name": "Go Juggle",
		"device_authorization_endpoint": "https://juggle.test/api/v1/devices/code",
		"token_endpoint": "https://juggle.test/api/v1/devices/token",
		"plan_endpoint": "https://juggle.test/api/v1/devices/plan",
		"session_endpoint": "https://juggle.test/api/v1/devices/sessions"
	}`, w.Body.String())
}
