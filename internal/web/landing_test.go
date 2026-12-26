package web

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

// The prerendered landing page is for "/" without a session only, a mini
// app's for its own path and the pages below it.
func TestServeAppPrerenderedPages(t *testing.T) {
	index := &fstest.MapFile{Data: []byte("<!doctype html>app")}
	built := fstest.MapFS{
		"index.html":                      index,
		"landing.html":                    {Data: []byte("<!doctype html>landing")},
		"pages/apps/lists.html":           {Data: []byte("<!doctype html>lists")},
		"pages/apps/lists/sub.html":       {Data: []byte("<!doctype html>a list")},
		"pages/apps/transform.html":       {Data: []byte("<!doctype html>transform")},
		"pages/apps/transform/slide.html": {Data: []byte("<!doctype html>slide")},
	}

	tests := []struct {
		name, path, session string
		files               fstest.MapFS
		want                string
	}{
		{"signed out", "/", "", built, "landing"},
		{"with a session", "/", "token", built, "app"},
		{"an app", "/apps/lists", "", built, "lists"},
		{"an app with a session", "/apps/lists/", "token", built, "lists"},
		{"a page below an app", "/apps/lists/1", "", built, "a list"},
		{"further below it", "/apps/lists/1/items/2", "", built, "a list"},
		{"an app's view", "/apps/transform/slide", "", built, "slide"},
		{"below an app without such pages", "/apps/transform/other", "", built, "app"},
		{"another page", "/about", "", built, "app"},
		{"an app in a build without it", "/apps/lists", "", fstest.MapFS{"index.html": index}, "app"},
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
