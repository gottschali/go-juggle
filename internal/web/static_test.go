package web

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

func TestServeApp(t *testing.T) {
	files := http.FS(fstest.MapFS{
		"index.html":                        {Data: []byte("<!doctype html>app")},
		"sw.js":                             {Data: []byte("// worker")},
		"assets/index-abc.js":               {Data: []byte("// bundle")},
		"landing/state-graph-531-dark.webp": {Data: []byte("webp")},
		"mountains/bachtel.jpg":             {Data: []byte("jpg")},
	})
	r := cacheHeaders(serveApp(files))

	cases := []struct {
		path   string
		status int
		body   string
	}{
		// Any file of the build, at its path, in whatever folder.
		{"/sw.js", 200, "// worker"},
		{"/assets/index-abc.js", 200, "// bundle"},
		{"/landing/state-graph-531-dark.webp", 200, "webp"},
		{"/mountains/bachtel.jpg", 200, "jpg"},
		// The client-side routes get the SPA.
		{"/", 200, "app"},
		{"/apps/tricks/0190", 200, "app"},
		{"/landing", 200, "app"},
		// A missing file or API route is a 404, not the SPA.
		{"/assets/index-old.js", 404, ""},
		{"/mountains/none.jpg", 404, ""},
		{"/api/v1/nothing", 404, ""},
		{"/static/missing", 404, ""},
		// Nothing outside the build.
		{"/../router.go", 404, ""},
	}
	for _, tc := range cases {
		t.Run(tc.path, func(t *testing.T) {
			w := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodGet, "/", nil)
			req.URL.Path = tc.path
			r.ServeHTTP(w, req)
			if w.Code != tc.status {
				t.Fatalf("status %d, want %d", w.Code, tc.status)
			}
			if tc.body != "" && !strings.Contains(w.Body.String(), tc.body) {
				t.Fatalf("body %q, want it to contain %q", w.Body.String(), tc.body)
			}
			// Not even under /assets/, whose files are otherwise kept for good.
			if cc := w.Header().Get("Cache-Control"); tc.status == http.StatusNotFound && cc != "no-store" {
				t.Fatalf("Cache-Control %q on a 404, want no-store", cc)
			}
		})
	}
}
