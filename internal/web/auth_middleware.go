package web

import (
	"context"
	"net/http"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
)

type ctxKey int

const (
	userCtxKey ctxKey = iota
	clientIPCtxKey
)

const sessionCookieName = "session"

// authenticator is the part of service.AuthService the auth middleware
// needs: the user a session token belongs to.
type authenticator interface {
	Authenticate(ctx context.Context, token string) (dbgen.User, error)
}

// tokenFromRequest extracts a session token from an Authorization: Bearer
// header (used by API / MCP callers) or from the session cookie (used by the
// browser SPA).
func tokenFromRequest(ctx huma.Context) (token string, fromCookie bool) {
	if authz := strings.TrimSpace(ctx.Header("Authorization")); len(authz) > len("Bearer ") && strings.EqualFold(authz[:7], "Bearer ") {
		if tok := strings.TrimSpace(authz[7:]); tok != "" {
			return tok, false
		}
	}
	cookie, err := huma.ReadCookie(ctx, sessionCookieName)
	if err != nil || cookie.Value == "" {
		return "", false
	}
	return cookie.Value, true
}

// requireAuth is the middleware of an operation (huma.Operation's
// Middlewares) that rejects unauthenticated requests with 401 before the
// handler runs, and makes the session's user available to the handler
// via currentUser.
func requireAuth(api huma.API, auth authenticator) huma.Middlewares {
	return huma.Middlewares{func(ctx huma.Context, next func(huma.Context)) {
		token, fromCookie := tokenFromRequest(ctx)
		if token == "" {
			_ = huma.WriteErr(api, ctx, http.StatusUnauthorized, "authentication required")
			return
		}
		user, err := auth.Authenticate(ctx.Context(), token)
		if err != nil {
			_ = huma.WriteErr(api, ctx, http.StatusUnauthorized, "authentication required")
			return
		}
		if fromCookie {
			renewSessionCookie(ctx, token, user)
		}
		next(huma.WithValue(ctx, userCtxKey, user))
	}}
}

// ownsSessionCookie are the operations that set the cookie themselves.
var ownsSessionCookie = map[string]bool{"logout": true, "logout-everywhere": true, "create-guest": true, "upgrade-guest": true, "merge-guest": true}

// renewSessionCookie pushes the cookie out along with its session
// (AuthService.Authenticate slides that), so it does not expire while the
// app is in use. Not for the operations that set the cookie themselves.
func renewSessionCookie(ctx huma.Context, token string, user dbgen.User) {
	if ownsSessionCookie[ctx.Operation().OperationID] {
		return
	}
	cookie := sessionCookie(token, time.Now().Add(service.SessionTTLFor(user)))
	ctx.AppendHeader("Set-Cookie", cookie.String())
	// A shared cache (a CDN, a proxy) must not keep the response, or it would
	// hand this session's cookie to the next visitor. A handler may still set
	// a stricter value, such as no-store.
	ctx.SetHeader("Cache-Control", "private")
}

// optionalAuth is requireAuth for endpoints that also serve visitors
// without an account, such as reading public lists and their tricks: a
// valid session makes its user available to the handler as with
// requireAuth, while a missing or invalid one leaves the zero user, whose
// invalid ID owns nothing and so can only read what is public.
func optionalAuth(auth authenticator) huma.Middlewares {
	return huma.Middlewares{func(ctx huma.Context, next func(huma.Context)) {
		token, fromCookie := tokenFromRequest(ctx)
		if token == "" {
			next(ctx)
			return
		}
		user, err := auth.Authenticate(ctx.Context(), token)
		if err != nil {
			next(ctx)
			return
		}
		if fromCookie {
			renewSessionCookie(ctx, token, user)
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
