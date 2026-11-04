package web

import (
	"bytes"
	"image/png"
	"maps"
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/fstest"

	"github.com/danielgtaylor/huma/v2"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestPatternImage(t *testing.T) {
	api := newTestAPI(t, func(api huma.API) { registerSiteswapRoutes(api) })
	resp := api.Get("/image/531")
	require.Equal(t, http.StatusOK, resp.Code, "body: %s", resp.Body.String())
	assert.Equal(t, "image/png", resp.Header().Get("Content-Type"))
	assert.Contains(t, resp.Header().Get("Cache-Control"), "max-age")
	img := must.OK(png.Decode(bytes.NewReader(resp.Body.Bytes())))(t)
	assert.Equal(t, 1200, img.Bounds().Dx())
}

func TestInfoPagePreviewTags(t *testing.T) {
	files := http.FS(fstest.MapFS{
		"index.html": {Data: []byte("<html><head>\n    <title>Go Juggle</title>\n</head><body>app</body></html>")},
	})
	app := serveApp(files)
	get := func(target string, header http.Header) string {
		req := httptest.NewRequest(http.MethodGet, target, nil)
		req.Host = "juggle.example"
		maps.Copy(req.Header, header)
		rec := httptest.NewRecorder()
		app.ServeHTTP(rec, req)
		require.Equal(t, http.StatusOK, rec.Code)
		return rec.Body.String()
	}

	t.Run("a pattern's info page describes the pattern", func(t *testing.T) {
		body := get("/apps/info?pattern=531", http.Header{"X-Forwarded-Proto": {"https"}})
		assert.Contains(t, body, "<title>Siteswap 531 · Go Juggle</title>")
		assert.NotContains(t, body, "<title>Go Juggle</title>")
		assert.Contains(t, body, `<meta property="og:image" content="https://juggle.example/api/v1/image/531" />`)
		assert.Contains(t, body, `<meta property="og:url" content="https://juggle.example/apps/info?pattern=531" />`)
		assert.Contains(t, body, `content="Siteswap 531: 3 props, period 3, max height 5, prime, ground state"`)
		assert.Contains(t, body, `<meta name="twitter:card" content="summary_large_image" />`)
		assert.Contains(t, body, "app")
	})

	t.Run("its notation is escaped", func(t *testing.T) {
		body := get("/apps/info?pattern=%3C3p%7C3p%3E", nil)
		assert.Contains(t, body, "<title>Siteswap &lt;3p|3p&gt; · Go Juggle</title>")
		assert.Contains(t, body, "http://juggle.example/api/v1/image/%3C3p%7C3p%3E")
	})

	for _, target := range []string{"/apps/info", "/apps/info?pattern=54", "/apps/tricks?pattern=531"} {
		t.Run("no tags on "+target, func(t *testing.T) {
			body := get(target, nil)
			assert.NotContains(t, body, "og:image")
			assert.Contains(t, body, "app")
		})
	}
}
