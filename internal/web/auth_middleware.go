package web

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
)

type ctxKey int

const userCtxKey ctxKey = iota

const sessionCookieName = "session"

// requireAuth is a huma operation option (see huma.Get's operationHandlers
// param) that rejects unauthenticated requests with 401 before the handler
// runs, and makes the session's user available to the handler via
// UserFromContext.
func requireAuth(api huma.API, auth *service.AuthService) func(o *huma.Operation) {
	return func(o *huma.Operation) {
		o.Middlewares = append(o.Middlewares, func(ctx huma.Context, next func(huma.Context)) {
			cookie, err := huma.ReadCookie(ctx, sessionCookieName)
			if err != nil || cookie.Value == "" {
				_ = huma.WriteErr(api, ctx, http.StatusUnauthorized, "authentication required")
				return
			}
			user, err := auth.Authenticate(ctx.Context(), cookie.Value)
			if err != nil {
				_ = huma.WriteErr(api, ctx, http.StatusUnauthorized, "authentication required")
				return
			}
			next(huma.WithValue(ctx, userCtxKey, user))
		})
	}
}

// optionalAuth is requireAuth for endpoints that also serve visitors
// without an account, such as reading public lists and their tricks: a
// valid session makes its user available to the handler as with
// requireAuth, while a missing or invalid one leaves the zero user, whose
// invalid ID owns nothing and so can only read what is public.
func optionalAuth(auth *service.AuthService) func(o *huma.Operation) {
	return func(o *huma.Operation) {
		o.Middlewares = append(o.Middlewares, func(ctx huma.Context, next func(huma.Context)) {
			cookie, err := huma.ReadCookie(ctx, sessionCookieName)
			if err != nil || cookie.Value == "" {
				next(ctx)
				return
			}
			user, err := auth.Authenticate(ctx.Context(), cookie.Value)
			if err != nil {
				next(ctx)
				return
			}
			next(huma.WithValue(ctx, userCtxKey, user))
		})
	}
}

// UserFromContext returns the authenticated user set by requireAuth or
// optionalAuth; without one it is the zero user, whose ID is invalid.
func UserFromContext(ctx context.Context) (dbgen.User, bool) {
	user, ok := ctx.Value(userCtxKey).(dbgen.User)
	return user, ok
}
