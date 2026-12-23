package web

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestBearerAuthMiddleware(t *testing.T) {
	api := newTestAPI(t, func(api huma.API) {
		huma.Register(api, huma.Operation{
			OperationID: "test-required",
			Method:      http.MethodGet,
			Path:        "/test-required",
			Middlewares: requireAuth(api, fakeAuth{}),
		}, func(ctx context.Context, _ *struct{}) (*output[map[string]string], error) {
			u := currentUser(ctx)
			return respond(map[string]string{"id": ID(u.ID).String()}), nil
		})

		huma.Register(api, huma.Operation{
			OperationID: "test-optional",
			Method:      http.MethodGet,
			Path:        "/test-optional",
			Middlewares: optionalAuth(fakeAuth{}),
		}, func(ctx context.Context, _ *struct{}) (*output[map[string]any], error) {
			_, ok := UserFromContext(ctx)
			return respond(map[string]any{"signedIn": ok}), nil
		})
	})

	// Missing auth on requireAuth -> 401.
	resp := api.Get("/test-required")
	assert.Equal(t, http.StatusUnauthorized, resp.Code)

	// Invalid Bearer token -> 401.
	resp = api.Get("/test-required", "Authorization: Bearer invalid")
	assert.Equal(t, http.StatusUnauthorized, resp.Code)

	// Valid Bearer token (including guest) works and sets no session cookie.
	resp = api.Get("/test-required", "Authorization: Bearer guest")
	require.Equal(t, http.StatusOK, resp.Code)
	assert.Empty(t, resp.Header().Get("Set-Cookie"))
	body := decodeBody[map[string]string](t, resp)
	assert.Equal(t, ID(testUser).String(), body["id"])

	// A session cookie, an account's as a guest's, is renewed with its session.
	for token, ttl := range map[string]time.Duration{"valid": service.SessionTTL, "guest": service.GuestSessionTTL} {
		resp = api.Get("/test-required", "Cookie: "+sessionCookieName+"="+token)
		require.Equal(t, http.StatusOK, resp.Code)
		renewed := resp.Result().Cookies()
		require.Len(t, renewed, 1, token)
		assert.Equal(t, token, renewed[0].Value)
		assert.Equal(t, "private", resp.Header().Get("Cache-Control"), token)
		assert.InDelta(t, ttl.Seconds(), time.Until(renewed[0].Expires).Seconds(), 60, token)
	}

	// optionalAuth with valid Bearer -> signedIn true.
	resp = api.Get("/test-optional", "Authorization: Bearer valid")
	require.Equal(t, http.StatusOK, resp.Code)
	optBody := decodeBody[map[string]any](t, resp)
	assert.Equal(t, true, optBody["signedIn"])

	// optionalAuth without auth -> signedIn false.
	resp = api.Get("/test-optional")
	require.Equal(t, http.StatusOK, resp.Code)
	optBody = decodeBody[map[string]any](t, resp)
	assert.Equal(t, false, optBody["signedIn"])
}
