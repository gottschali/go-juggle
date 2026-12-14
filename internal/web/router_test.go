package web

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

// TestRouterRegistersEveryRouteGroup checks the router mounts each group
// of routes: a group whose register call went missing would otherwise
// vanish without a test noticing, since each group is tested on its own.
func TestRouterRegistersEveryRouteGroup(t *testing.T) {
	srv := httptest.NewServer(NewHandler(Deps{Queries: dbgen.New(nil)}))
	defer srv.Close()

	resp, err := http.Get(srv.URL + "/api/v1/openapi.json")
	require.NoError(t, err)
	defer func() { _ = resp.Body.Close() }()
	require.Equal(t, http.StatusOK, resp.StatusCode)

	var spec struct {
		Paths map[string]map[string]struct {
			Tags []string `json:"tags"`
		} `json:"paths"`
	}
	require.NoError(t, json.NewDecoder(resp.Body).Decode(&spec))
	listTrick := spec.Paths["/lists/{id}/tricks/{trickId}"]
	for _, method := range []string{"get", "put", "delete"} {
		assert.Contains(t, listTrick, method)
	}
	assert.NotContains(t, spec.Paths, "/lists/{listId}/tricks/{id}")

	tags := map[string]bool{}
	for _, methods := range spec.Paths {
		for _, op := range methods {
			for _, tag := range op.Tags {
				tags[tag] = true
			}
		}
	}
	for _, want := range []string{
		"Siteswap", "Auth", "Tricks", "Lists", "Tags", "Practice", "Plans", "Criteria", "Reviews", "Templates",
		"Goals", "Stats", "Rates", "Settings", "Import", "Admin", "Trivia", "Feedback", "Announcements",
	} {
		assert.True(t, tags[want], "no route tagged %q", want)
	}
}

// TestRouterWithoutADatabase checks the siteswap routes are all that is
// served without one.
func TestRouterWithoutADatabase(t *testing.T) {
	srv := httptest.NewServer(NewHandler(Deps{}))
	defer srv.Close()

	for path, want := range map[string]int{
		"/api/v1/health":     http.StatusOK,
		"/api/v1/info/531":   http.StatusOK,
		"/api/v1/tricks":     http.StatusNotFound,
		"/api/v1/auth/login": http.StatusNotFound,
	} {
		resp, err := http.Get(srv.URL + path)
		require.NoError(t, err)
		_ = resp.Body.Close()
		assert.Equal(t, want, resp.StatusCode, path)
	}
}
