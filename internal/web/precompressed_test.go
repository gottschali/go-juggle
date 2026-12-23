package web

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/stretchr/testify/assert"
)

// TestServeBrotli checks that a file with a .br copy beside it is sent as
// that copy to a client that accepts Brotli, and compressed on the fly as
// before for one that does not.
func TestServeBrotli(t *testing.T) {
	module := []byte(strings.Repeat("wasm ", 1000))
	r := compress(serveApp(http.FS(fstest.MapFS{
		"index.html":            {Data: []byte("<!doctype html>app")},
		"wasm/siteswap.wasm":    {Data: module},
		"wasm/siteswap.wasm.br": {Data: []byte("brotli")},
		"assets/plain.js":       {Data: module},
	})))

	cases := []struct {
		path, accept, encoding, body string
	}{
		{"/wasm/siteswap.wasm", "gzip, deflate, br, zstd", "br", "brotli"},
		{"/wasm/siteswap.wasm", "br;q=0.5", "br", "brotli"},
		{"/wasm/siteswap.wasm", "gzip, br;q=0", "gzip", ""},
		{"/wasm/siteswap.wasm", "gzip", "gzip", ""},
		{"/wasm/siteswap.wasm", "", "", string(module)},
		// No .br copy: compressed on the fly, as before.
		{"/assets/plain.js", "gzip, br", "gzip", ""},
	}
	for _, tc := range cases {
		t.Run(tc.path+" "+tc.accept, func(t *testing.T) {
			w := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodGet, tc.path, nil)
			req.Header.Set("Accept-Encoding", tc.accept)
			r.ServeHTTP(w, req)
			assert.Equal(t, http.StatusOK, w.Code)
			assert.Equal(t, tc.encoding, w.Header().Get("Content-Encoding"))
			assert.Contains(t, w.Header().Values("Vary"), "Accept-Encoding")
			if tc.body != "" {
				assert.Equal(t, tc.body, w.Body.String())
			}
			if tc.path == "/wasm/siteswap.wasm" {
				assert.Equal(t, "application/wasm", w.Header().Get("Content-Type"))
			}
		})
	}
}
