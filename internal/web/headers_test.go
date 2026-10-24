package web

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

// TestCacheHeaders checks that only the content-hashed bundles are cached
// for good, the rest of the app is revalidated, and the API is left alone.
func TestCacheHeaders(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(securityHeaders, cacheHeaders)
	r.NoRoute(func(c *gin.Context) { c.Status(http.StatusOK) })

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
		if got := w.Header().Get("Cache-Control"); got != want {
			t.Errorf("%s: Cache-Control = %q, want %q", path, got, want)
		}
		if w.Header().Get("Content-Security-Policy") == "" {
			t.Errorf("%s: no Content-Security-Policy", path)
		}
	}
}
