package web

import (
	"context"
	"net/http"
	"testing"

	"github.com/danielgtaylor/huma/v2"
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
