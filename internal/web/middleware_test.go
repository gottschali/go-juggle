package web

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/stretchr/testify/require"
)

// TestCompress checks that text and the wasm module are compressed and
// images, already compressed, are not.
func TestCompress(t *testing.T) {
	body := strings.Repeat("juggle ", 1000)
	for contentType, want := range map[string]string{
		"text/javascript; charset=utf-8": "gzip",
		"application/wasm":               "gzip",
		"image/svg+xml":                  "gzip",
		"image/png":                      "",
		"image/webp":                     "",
		"image/jpeg":                     "",
	} {
		h := compress(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", contentType)
			_, _ = w.Write([]byte(body))
		}))
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.Header.Set("Accept-Encoding", "gzip")
		h.ServeHTTP(w, req)
		got := w.Header().Get("Content-Encoding")
		assert.Equal(t, want, got, "%s: Content-Encoding = %q, want %q", contentType, got, want)
	}
}

func TestRecoverPanics(t *testing.T) {
	h := recoverPanics(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		panic("boom")
	}))
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/", nil))
	require.Equal(t, http.StatusInternalServerError, w.Code)
}
