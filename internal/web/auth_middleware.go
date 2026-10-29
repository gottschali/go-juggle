package web

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

type ctxKey int

const userCtxKey ctxKey = iota

const sessionCookieName = "session"

// authenticator is the part of service.AuthService the auth middleware
// needs: the user a session token belongs to.
type authenticator interface {
	Authenticate(ctx context.Context, token string) (dbgen.User, error)
}

// requireAuth is the middleware of an operation (huma.Operation's
// Middlewares) that rejects unauthenticated requests with 401 before the
// handler runs, and makes the session's user available to the handler
// via currentUser.
func requireAuth(api huma.API, auth authenticator) huma.Middlewares {
	return huma.Middlewares{func(ctx huma.Context, next func(huma.Context)) {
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
	}}
}

// optionalAuth is requireAuth for endpoints that also serve visitors
// without an account, such as reading public lists and their tricks: a
// valid session makes its user available to the handler as with
// requireAuth, while a missing or invalid one leaves the zero user, whose
// invalid ID owns nothing and so can only read what is public.
func optionalAuth(auth authenticator) huma.Middlewares {
	return huma.Middlewares{func(ctx huma.Context, next func(huma.Context)) {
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
	}}
}

// UserFromContext returns the authenticated user set by requireAuth or
// optionalAuth; without one it is the zero user, whose ID is invalid.
func UserFromContext(ctx context.Context) (dbgen.User, bool) {
	user, ok := ctx.Value(userCtxKey).(dbgen.User)
	return user, ok
}

// currentUser is the user requireAuth let through. Only a handler behind
// requireAuth may call it: without a user, the route was registered
// without its guard, which is a bug to fail on loudly rather than a
// request to serve as nobody. (TestCurrentUserOnlyBehindRequireAuth
// checks the registrations.)
func currentUser(ctx context.Context) dbgen.User {
	user, ok := UserFromContext(ctx)
	if !ok {
		panic("currentUser: no user in the context; the route is missing requireAuth")
	}
	return user
}
