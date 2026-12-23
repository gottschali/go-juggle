package web

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/assert"
)

// TestCacheHeaders checks that only the content-hashed bundles are cached
// for good, the rest of the app is revalidated, and the API is left alone.
func TestCacheHeaders(t *testing.T) {
	r := securityHeaders(cacheHeaders(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})))

	for path, want := range map[string]string{
		"/assets/index-qhgBTZu_.js": "public, max-age=31536000, immutable",
		"/":                         "no-cache",
		"/apps/info":                "no-cache",
		"/sw.js":                    "no-cache",
		"/wasm/siteswap.wasm":       "no-cache",
		"/api/v1/health":            "",
	} {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		got := w.Header().Get("Cache-Control")
		assert.Equal(t, want, got, "%s: Cache-Control = %q, want %q", path, got, want)
		csp := w.Header().Get("Content-Security-Policy")
		assert.NotEmpty(t, csp, "%s: no Content-Security-Policy", path)
		assert.Contains(t, csp, "media-src 'self' blob: https:;", path)
		assert.Contains(t, csp, "https://www.youtube-nocookie.com", path)
		assert.Contains(t, csp, "https://ko-fi.com", "%s: CSP missing ko-fi frame-src", path)
		assert.Contains(t, w.Header().Get("Permissions-Policy"), "microphone=(self)", path)
	}
}
