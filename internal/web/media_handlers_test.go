package web

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"
	"os"
	"testing"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humago"
	"github.com/gottschali/go-juggle/internal/blobstore"
	"github.com/gottschali/go-juggle/internal/db/dbtest"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/must"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMain(m *testing.M) { os.Exit(dbtest.Main(m)) }

func TestMediaUploadUnavailable(t *testing.T) {
	w := httptest.NewRecorder()
	NewHandler(Deps{}).ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/api/v1/media", nil))
	assert.Equal(t, http.StatusServiceUnavailable, w.Code)
}

func TestMediaHTTPVisibility(t *testing.T) {
	const id = "01935f3b-7c4a-7def-8123-0123456789af"
	pool := dbtest.NewPool(t)
	q := dbgen.New(pool)
	must.OK(q.CreateUser(t.Context(), dbgen.CreateUserParams{
		ID: testUser, Username: "media-owner", Email: pgtype.Text{String: "media@example.com", Valid: true},
		PasswordHash: pgtype.Text{String: "test", Valid: true},
	}))(t)
	files := must.OK(blobstore.NewLocal(t.TempDir()))(t)
	t.Cleanup(func() { assert.NoError(t, files.Close()) })
	media := service.NewMediaService(q, pool, files)
	profiles := service.NewProfileService(q)
	mux := http.NewServeMux()
	api := humago.NewWithPrefix(mux, apiBase, huma.DefaultConfig("test", "1"))
	registerMediaUpload(api, media, fakeAuth{})
	registerProfileRoutes(api, profiles, fakeAuth{})
	mux.HandleFunc("GET /media/", serveMedia(media, files, fakeAuth{}))

	data := must.OK(base64.StdEncoding.DecodeString("UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoBAAEAAgA0JaACdLoB+AADsAD+8MQL/yC5YXXI1/8gP+QH/ID/+PIAAAA="))(t)
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	require.NoError(t, form.WriteField("id", id))
	require.NoError(t, form.WriteField("purpose", "profile_picture"))
	part := must.OK(form.CreatePart(textproto.MIMEHeader{
		"Content-Disposition": {`form-data; name="file"; filename="picture.webp"`},
		"Content-Type":        {"image/webp"},
	}))(t)
	must.OK(part.Write(data))(t)
	require.NoError(t, form.Close())
	request := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/api/v1/media", &body)
	request.Header.Set("Content-Type", form.FormDataContentType())
	request.AddCookie(&http.Cookie{Name: sessionCookieName, Value: "valid"})
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, request)
	require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
	url := "/media/" + id + ".webp"
	assert.Contains(t, w.Body.String(), url)

	get := func(cookie, etag string) *httptest.ResponseRecorder {
		r := httptest.NewRequestWithContext(t.Context(), http.MethodGet, url, nil)
		if cookie != "" {
			r.AddCookie(&http.Cookie{Name: sessionCookieName, Value: cookie})
		}
		if etag != "" {
			r.Header.Set("If-None-Match", etag)
		}
		response := httptest.NewRecorder()
		mux.ServeHTTP(response, r)
		return response
	}
	assert.Equal(t, http.StatusNotFound, get("valid", "").Code)
	settings := must.OK(json.Marshal(ProfilePreferences{
		PictureURL: url, Links: []string{},
	}))(t)
	request = httptest.NewRequestWithContext(t.Context(), http.MethodPut, "/api/v1/profile", bytes.NewReader(settings))
	request.Header.Set("Content-Type", "application/json")
	request.AddCookie(&http.Cookie{Name: sessionCookieName, Value: "valid"})
	w = httptest.NewRecorder()
	mux.ServeHTTP(w, request)
	require.Equal(t, http.StatusOK, w.Code, w.Body.String())

	private := get("valid", "")
	assert.Equal(t, http.StatusOK, private.Code)
	assert.Equal(t, "no-store", private.Header().Get("Cache-Control"))
	assert.Equal(t, data, private.Body.Bytes())
	assert.Equal(t, http.StatusNotFound, get("", "").Code)
	must.OK(profiles.SetVisibility(t.Context(), testUser, true))(t)
	public := get("", "")
	require.Equal(t, http.StatusOK, public.Code)
	etag := public.Header().Get("ETag")
	require.NotEmpty(t, etag)
	assert.Equal(t, http.StatusNotModified, get("", etag).Code)
	must.OK(profiles.SetVisibility(t.Context(), testUser, false))(t)
	assert.Equal(t, http.StatusNotFound, get("", etag).Code)
}
