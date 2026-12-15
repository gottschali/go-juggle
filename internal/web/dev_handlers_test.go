package web

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

const devData = `{
  "note": "n",
  "tricks": {
    "3balltricks/Box": {"needs": ["handPath"]},
    "3balltricks/Mills": {"needs": []}
  }
}
`

func devServer(t *testing.T) (http.Handler, string) {
	t.Helper()
	file := filepath.Join(t.TempDir(), "animations.json")
	require.NoError(t, os.WriteFile(file, []byte(devData), 0o600))
	return NewHandler(Deps{DevReviewFile: file, DevGifCache: t.TempDir()}), file
}

func devRequest(h http.Handler, method, body, remote string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, devReviewPath, strings.NewReader(body))
	req.RemoteAddr = remote
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestDevReviewSavesOneTrickLine(t *testing.T) {
	h, file := devServer(t)
	rec := devRequest(h, http.MethodPost,
		`{"slug":"3balltricks/Box","entry":{"rules":[{"select":{"height":2},"mods":[{"id":"slam"}]}],"needs":["handPath"],"comment":"a <b> & é","reviewed":false}}`,
		"127.0.0.1:5555")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	got := string(must.OK(os.ReadFile(file))(t))
	want := strings.Replace(devData,
		`    "3balltricks/Box": {"needs": ["handPath"]},`,
		`    "3balltricks/Box": {"rules": [{"select": {"height": 2}, "mods": [{"id": "slam"}]}], "needs": ["handPath"], "comment": "a <b> & é", "reviewed": false},`,
		1)
	// line by line, not as JSON: the layout is what is checked
	assert.Equal(t, strings.Split(want, "\n"), strings.Split(got, "\n"), "only that trick's line, spaced as the file writes it, its keys in order")

	read := devRequest(h, http.MethodGet, "", "127.0.0.1:5555")
	assert.Equal(t, got, read.Body.String(), "the page reads what was saved")
}

func TestDevReviewRefuses(t *testing.T) {
	h, file := devServer(t)
	assert.Equal(t, http.StatusBadRequest, devRequest(h, http.MethodPost, `{"slug":"3balltricks/Nope","entry":{}}`, "127.0.0.1:1").Code, "a trick not in the data")
	assert.Equal(t, http.StatusBadRequest, devRequest(h, http.MethodPost, `{"slug":"3balltricks/Box","entry":[1]}`, "127.0.0.1:1").Code, "an entry that is not an object")
	assert.Equal(t, http.StatusForbidden, devRequest(h, http.MethodPost, `{"slug":"3balltricks/Box","entry":{}}`, "192.0.2.7:1").Code, "another machine")
	assert.Equal(t, http.StatusForbidden, devRequest(h, http.MethodGet, "", "192.0.2.7:1").Code, "another machine")
	assert.Equal(t, strings.Split(devData, "\n"), strings.Split(string(must.OK(os.ReadFile(file))(t)), "\n"), "nothing written")
}

func TestDevRoutesOnlyForDevelopment(t *testing.T) {
	rec := devRequest(NewHandler(Deps{}), http.MethodPost, `{"slug":"3balltricks/Box","entry":{}}`, "127.0.0.1:1")
	assert.NotEqual(t, http.StatusOK, rec.Code)
}
