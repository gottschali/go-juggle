package web

import (
	"context"
	"errors"
	"net/http"
	"os/exec"
	"strings"
	"testing"

	"github.com/danielgtaylor/huma/v2"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// TestSiteswapRoutes covers what the siteswap routes do with a request:
// the parameters they turn away (huma's range checks, and the library's
// own refusals as 422) and a good request's answer. The library has its
// own tests; these are the web layer's.
func TestSiteswapRoutes(t *testing.T) {
	api := newTestAPI(t, func(api huma.API) { registerSiteswapRoutes(api) })
	longPattern := strings.Repeat("5", 257)
	for _, tc := range []routeCase{
		{name: "a diagram", path: "/diagram?props=3&height=5", status: http.StatusOK},
		{name: "a diagram without props", path: "/diagram?height=5", status: http.StatusUnprocessableEntity},
		{name: "a diagram too high", path: "/diagram?props=3&height=21", status: http.StatusUnprocessableEntity, problem: "query.height"},
		{name: "a diagram with more props than height", path: "/diagram?props=9&height=2", status: http.StatusUnprocessableEntity},
		{name: "a diagram grid", path: "/diagram/grid?props=3&height=5", status: http.StatusOK},
		{name: "a diagram grid with props out of range", path: "/diagram/grid?props=0&height=5", status: http.StatusUnprocessableEntity, problem: "query.props"},
		{name: "a pattern's path through the diagram", path: "/diagram/path/531?height=5", status: http.StatusOK},
		{name: "the path of an invalid pattern", path: "/diagram/path/54?height=5", status: http.StatusUnprocessableEntity},
		{name: "the path of a pattern too long", path: "/diagram/path/" + longPattern + "?height=5", status: http.StatusUnprocessableEntity, problem: "path.pattern"},
		{name: "generating", path: "/generate?props=3&height=5&period=3", status: http.StatusOK},
		{name: "generating with a limit", path: "/generate?props=3&height=5&period=3&limit=2", status: http.StatusOK},
		{name: "generating with a limit of none", path: "/generate?props=3&limit=0", status: http.StatusUnprocessableEntity, problem: "query.limit"},
		{name: "generating with a filter that is not one", path: "/generate?props=3&height=5&period=3&filter=nonsense", status: http.StatusUnprocessableEntity},
		{name: "generating without props", path: "/generate", status: http.StatusUnprocessableEntity},
		{name: "a valid pattern's info", path: "/info/531", status: http.StatusOK},
		{name: "an invalid pattern's info", path: "/info/54", status: http.StatusOK},
		{name: "a state graph", path: "/graph?props=3&height=5", status: http.StatusOK},
		{name: "a state graph, multiplex", path: "/graph?props=2&height=4&multiplex=2", status: http.StatusOK},
		{name: "a state graph of too many multiplexes", path: "/graph?props=3&height=5&multiplex=11", status: http.StatusUnprocessableEntity, problem: "query.multiplex"},
		{name: "a state graph too big", path: "/graph?props=10&height=20", status: http.StatusUnprocessableEntity},
		{name: "a pattern's graph", path: "/graph/531", status: http.StatusOK},
		{name: "the graph of an invalid pattern", path: "/graph/54", status: http.StatusUnprocessableEntity},
		{name: "a pattern's compressed graph", path: "/graph/531?compress=true", status: http.StatusOK},
		{name: "a graph SVG of nonsense", path: "/graph/svg?props=many", status: http.StatusUnprocessableEntity},
	} {
		t.Run(tc.name, func(t *testing.T) {
			tc.method, tc.noAuth = http.MethodGet, true
			tc.run(t, api)
		})
	}
}

// TestGraphSVG checks the graph comes as an SVG document, when graphviz
// is there to lay it out.
func TestGraphSVG(t *testing.T) {
	if _, err := exec.LookPath("dot"); err != nil {
		t.Skip("graphviz is not installed")
	}
	api := newTestAPI(t, func(api huma.API) { registerSiteswapRoutes(api) })
	resp := api.Get("/graph/svg?props=2&height=3")
	require.Equal(t, http.StatusOK, resp.Code, "body: %s", resp.Body.String())
	assert.Equal(t, "image/svg+xml", resp.Header().Get("Content-Type"))
	assert.Contains(t, resp.Body.String(), "<svg")
}

// TestGenerateStatus checks a search that ran out of time is a 503, which
// a client can tell from a request it has to change.
func TestGenerateStatus(t *testing.T) {
	for _, tc := range []struct {
		name   string
		err    error
		status int
	}{
		{"timed out", context.DeadlineExceeded, http.StatusServiceUnavailable},
		{"cancelled", context.Canceled, http.StatusServiceUnavailable},
		{"a bad request", errors.New("period must be positive"), http.StatusUnprocessableEntity},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var se huma.StatusError
			require.ErrorAs(t, generateStatus(tc.err), &se)
			assert.Equal(t, tc.status, se.GetStatus())
		})
	}
}
