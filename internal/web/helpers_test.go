package web

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humago"
	"github.com/danielgtaylor/huma/v2/humatest"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

// The route suites run a group's routes against fake services, so they
// cover what the web layer decides (which service call a request makes,
// with what, and what it answers) without a database. This file is what
// they share.

const (
	testSession = "Cookie: session=valid"
	testTrick   = "01935f3b-7c4a-7def-8123-0123456789ab"
	testLog     = "01935f3b-7c4a-7def-8123-0123456789ac"
	testList    = "01935f3b-7c4a-7def-8123-0123456789ad"
	testGoal    = "01935f3b-7c4a-7def-8123-0123456789ae"
	testItem    = "01935f3b-7c4a-7def-8123-0123456789af"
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

// wholeBody is where huma places a problem with a request body as a whole,
// rather than with one of its fields.
const wholeBody = "body"

// errBoom is the error of a service that fails in a way the web layer
// has no status for, so a 500.
var errBoom = errors.New("boom")

// fakeAuth takes the one session cookie testSession sends.
type fakeAuth struct{}

func (fakeAuth) Authenticate(_ context.Context, token string) (dbgen.User, error) {
	switch token {
	case "valid":
		return dbgen.User{ID: testUser}, nil
	case "guest":
		return dbgen.User{ID: testUser, IsGuest: true}, nil
	}
	return dbgen.User{}, errors.New("no such session")
}

// newTestAPI is an API for register to add routes to. It is routed by
// net/http's ServeMux, as the server is, so a literal path such as
// /graph/svg wins over /graph/{pattern} here as it does there.
func newTestAPI(t *testing.T, register func(huma.API)) humatest.TestAPI {
	t.Helper()
	api := humatest.Wrap(t, humago.New(http.NewServeMux(), huma.DefaultConfig("test", "1")))
	register(api)
	return api
}

// callLog records the calls a fake service gets, each as one line such as
// "Create 01935f3b-...", so a case states the calls it expects as a list
// of strings.
type callLog struct{ calls []string }

func (l *callLog) record(method string, args ...any) {
	parts := []string{method}
	for _, a := range args {
		if u, ok := a.(pgtype.UUID); ok {
			b, _ := ID(u).MarshalText()
			a = string(b)
		}
		parts = append(parts, fmt.Sprint(a))
	}
	l.calls = append(l.calls, strings.Join(parts, " "))
}

// routeCase is one request to a route and how it must be answered.
type routeCase struct {
	name, method, path string
	body               any
	noAuth             bool   // send no session cookie
	status             int    // the response's status
	problem            string // where a rejected request went wrong, as huma names it
	calls              []string
}

// run sends the request, checks the status and where a rejection points,
// and returns the response.
func (tc routeCase) run(t *testing.T, api humatest.TestAPI) *httptest.ResponseRecorder {
	t.Helper()
	args := []any{}
	if !tc.noAuth {
		args = append(args, testSession)
	}
	if tc.body != nil {
		args = append(args, tc.body)
	}
	resp := api.Do(tc.method, tc.path, args...)
	body := resp.Body.String()
	require.Equal(t, tc.status, resp.Code, "body: %s", body)
	if tc.problem != "" {
		var problem huma.ErrorModel
		require.NoError(t, json.Unmarshal([]byte(body), &problem))
		var where []string
		for _, d := range problem.Errors {
			where = append(where, d.Location)
		}
		assert.Contains(t, strings.Join(where, " "), tc.problem, "body: %s", body)
	}
	return resp
}

// decodeBody is the response body of a successful request, decoded.
func decodeBody[T any](t *testing.T, resp *httptest.ResponseRecorder) T {
	t.Helper()
	var v T
	require.NoError(t, json.Unmarshal(resp.Body.Bytes(), &v), "body: %s", resp.Body.String())
	return v
}

// requireOK is resp, once it is known to be a 200.
func requireOK(t *testing.T, resp *httptest.ResponseRecorder) *httptest.ResponseRecorder {
	t.Helper()
	require.Equal(t, 200, resp.Code, "body: %s", resp.Body.String())
	return resp
}
