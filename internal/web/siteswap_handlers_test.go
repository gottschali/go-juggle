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
		{name: "a ladder", path: "/ladder/531", status: http.StatusOK},
		{name: "a ladder for the full period", path: "/ladder/741?repeat=full", status: http.StatusOK},
		{name: "a ladder of a span", path: "/ladder/531?repeat=span", status: http.StatusOK},
		{name: "a ladder of periods", path: "/ladder/531?repeat=3", status: http.StatusOK},
		{name: "a ladder of beats", path: "/ladder/531?beats=24", status: http.StatusOK},
		{name: "a ladder of a multiplex pattern", path: "/ladder/[34]1", status: http.StatusOK},
		{name: "a ladder of an invalid pattern", path: "/ladder/54", status: http.StatusUnprocessableEntity},
		{name: "a ladder repeated by nonsense", path: "/ladder/531?repeat=often", status: http.StatusUnprocessableEntity},
		{name: "a ladder of too many beats", path: "/ladder/531?beats=2001", status: http.StatusUnprocessableEntity, problem: "query.beats"},
		{name: "a ladder of a pattern too long", path: "/ladder/" + longPattern, status: http.StatusUnprocessableEntity, problem: "path.pattern"},
		{name: "a ladder as text", path: "/ladder/531/text", status: http.StatusOK},
		{name: "a ladder as text, one row", path: "/ladder/531/text?hands=1&color=prop", status: http.StatusOK},
		{name: "a ladder as text of three rows", path: "/ladder/531/text?hands=3", status: http.StatusUnprocessableEntity, problem: "query.hands"},
		{name: "a ladder as text in no colour known", path: "/ladder/531/text?color=pink", status: http.StatusUnprocessableEntity, problem: "query.color"},
		{name: "a transition", path: "/transition?patterns=531,441", status: http.StatusOK},
		{name: "a transition one way", path: "/transition?patterns=531&patterns=441&one_way=true", status: http.StatusOK},
		{name: "a transition of no patterns", path: "/transition", status: http.StatusUnprocessableEntity},
		{name: "a transition of too many patterns", path: "/transition?patterns=3,423,441,531,51,612,4413,52233,55500", status: http.StatusUnprocessableEntity, problem: "query.patterns"},
		{name: "a transition between props", path: "/transition?patterns=531,4", status: http.StatusUnprocessableEntity},
		{name: "a transition of an invalid pattern", path: "/transition?patterns=54", status: http.StatusUnprocessableEntity},
		{name: "an edge cover", path: "/edge-cover?props=3&height=5", status: http.StatusOK},
		{name: "an open edge cover", path: "/edge-cover?props=3&height=5&open=true", status: http.StatusOK},
		{name: "an edge cover from a state", path: "/edge-cover?props=3&height=5&start=1101", status: http.StatusOK},
		{name: "an edge cover of a graph too big", path: "/edge-cover?props=7&height=14", status: http.StatusUnprocessableEntity},
		{name: "generating", path: "/generate?props=3&height=5&period=3", status: http.StatusOK},
		{name: "generating with a limit", path: "/generate?props=3&height=5&period=3&limit=2", status: http.StatusOK},
		{name: "re-timing", path: "/retime/(8,c)(0,0)(8,0)(0,c)(8,0)(0,0)?rhythm=3:2", status: http.StatusOK},
		{name: "re-timing onto no rhythm", path: "/retime/(4,4)?rhythm=3:3", status: http.StatusUnprocessableEntity},
		{name: "sliding", path: "/slide/51", status: http.StatusOK},
		{name: "sliding what does not slide", path: "/slide/531", status: http.StatusUnprocessableEntity},
		{name: "generating polyrhythms", path: "/generate?props=4&height=0-6&period=1&rhythm=3:2", status: http.StatusOK},
		{name: "generating polyrhythms of too many cycles", path: "/generate?props=4&height=0-6&period=1-4&rhythm=3:2", status: http.StatusUnprocessableEntity},
		{name: "generating polyrhythms of no rhythm", path: "/generate?props=4&height=0-6&period=1&rhythm=3", status: http.StatusUnprocessableEntity},
		{name: "generating sync patterns", path: "/generate?props=3&height=0-4&period=1-2&filter=sync=only", status: http.StatusOK},
		{name: "generating sync patterns too long", path: "/generate?props=3&height=0-4&period=1-11&filter=sync=include", status: http.StatusUnprocessableEntity},
		{name: "generating with a limit of none", path: "/generate?props=3&limit=0", status: http.StatusUnprocessableEntity, problem: "query.limit"},
		{name: "generating with a filter that is not one", path: "/generate?props=3&height=5&period=3&filter=nonsense", status: http.StatusUnprocessableEntity},
		{name: "generating without props", path: "/generate", status: http.StatusUnprocessableEntity},
		{name: "a valid pattern's info", path: "/info/531", status: http.StatusOK},
		{name: "an invalid pattern's info", path: "/info/54", status: http.StatusOK},
		{name: "a state graph", path: "/graph?props=3&height=5", status: http.StatusOK},
		{name: "a state graph, multiplex", path: "/graph?props=2&height=4&multiplex=2", status: http.StatusOK},
		{name: "a state graph of too many multiplexes", path: "/graph?props=3&height=5&multiplex=11", status: http.StatusUnprocessableEntity, problem: "query.multiplex"},
		{name: "a state graph too big", path: "/graph?props=10&height=20", status: http.StatusUnprocessableEntity},
		{name: "a sync state graph", path: "/graph?props=4&height=6&sync=true", status: http.StatusOK},
		{name: "a sync state graph too big", path: "/graph?props=10&height=20&sync=true", status: http.StatusUnprocessableEntity},
		{name: "a sync pattern's graph", path: "/graph/(4,2x)*", status: http.StatusOK},
		{name: "a pattern's graph", path: "/graph/531", status: http.StatusOK},
		{name: "the graph of an invalid pattern", path: "/graph/54", status: http.StatusUnprocessableEntity},
		{name: "a pattern's compressed graph", path: "/graph/531?compress=true", status: http.StatusOK},
		{name: "a graph SVG of nonsense", path: "/graph/svg?props=many", status: http.StatusUnprocessableEntity},
		{name: "a pattern's image", path: "/image/531", status: http.StatusOK},
		{name: "a passing pattern's image", path: "/image/%3C3p%7C3p%3E", status: http.StatusOK},
		{name: "the image of an invalid pattern", path: "/image/54", status: http.StatusUnprocessableEntity},
		{name: "the image of a pattern too long", path: "/image/" + longPattern, status: http.StatusUnprocessableEntity, problem: "path.pattern"},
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
