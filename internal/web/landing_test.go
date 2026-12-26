package web

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

// The prerendered landing page is for "/" without a session only.
func TestServeAppLandingPage(t *testing.T) {
	index := &fstest.MapFile{Data: []byte("<!doctype html>app")}
	built := fstest.MapFS{"index.html": index, "landing.html": {Data: []byte("<!doctype html>landing")}}

	tests := []struct {
		name, path, session string
		files               fstest.MapFS
		want                string
	}{
		{"signed out", "/", "", built, "landing"},
		{"with a session", "/", "token", built, "app"},
		{"another page", "/apps/lists", "", built, "app"},
		{"a build without it", "/", "", fstest.MapFS{"index.html": index}, "app"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, tt.path, nil)
			if tt.session != "" {
				req.AddCookie(&http.Cookie{Name: sessionCookieName, Value: tt.session})
			}
			rec := httptest.NewRecorder()
			serveApp(http.FS(tt.files)).ServeHTTP(rec, req)
			if rec.Code != http.StatusOK || !strings.HasSuffix(rec.Body.String(), tt.want) {
				t.Fatalf("got %d %q, want the %s page", rec.Code, rec.Body.String(), tt.want)
			}
			if tt.want == "landing" && rec.Header().Get("Last-Modified") != "" {
				t.Error("the landing page must not be revalidated against index.html")
			}
		})
	}
}
