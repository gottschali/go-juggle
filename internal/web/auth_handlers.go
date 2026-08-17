package web

import (
	"context"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/gottschali/go-juggle/internal/service"
)

type userOutput struct {
	Body struct {
		ID    string `json:"id" doc:"User id"`
		Email string `json:"email" doc:"User email"`
	}
}

type loginOutput struct {
	SetCookie http.Cookie `header:"Set-Cookie"`
	Body      struct {
		ID    string `json:"id" doc:"User id"`
		Email string `json:"email" doc:"User email"`
	}
}

// registerAuthRoutes registers the dev-only login flow. Only called when
// DevLoginEnabled is set (see Deps) — this is not a real auth mechanism,
// just enough to unblock building/testing ownership.
func registerAuthRoutes(api huma.API, auth *service.AuthService) {
	huma.Post(api, "/auth/dev-login", func(ctx context.Context, input *struct {
		Body struct {
			Email string `json:"email" format:"email" doc:"Email to log in as; creates the user if it doesn't exist yet"`
		}
	}) (*loginOutput, error) {
		user, token, err := auth.DevLogin(ctx, input.Body.Email)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to log in", err)
		}
		resp := &loginOutput{}
		resp.SetCookie = sessionCookie(token, time.Now().Add(service.SessionTTL))
		resp.Body.ID = user.ID.String()
		resp.Body.Email = user.Email
		return resp, nil
	})

	type logoutOutput struct {
		SetCookie http.Cookie `header:"Set-Cookie"`
	}
	huma.Post(api, "/auth/logout", func(ctx context.Context, input *struct {
		Cookie http.Cookie `cookie:"session"`
	}) (*logoutOutput, error) {
		if input.Cookie.Value != "" {
			if err := auth.Logout(ctx, input.Cookie.Value); err != nil {
				return nil, huma.Error500InternalServerError("failed to log out", err)
			}
		}
		resp := &logoutOutput{}
		resp.SetCookie = sessionCookie("", time.Unix(0, 0))
		return resp, nil
	}, requireAuth(api, auth))

	huma.Get(api, "/auth/me", func(ctx context.Context, _ *struct{}) (*userOutput, error) {
		user, ok := UserFromContext(ctx)
		if !ok {
			return nil, huma.Error401Unauthorized("authentication required")
		}
		resp := &userOutput{}
		resp.Body.ID = user.ID.String()
		resp.Body.Email = user.Email
		return resp, nil
	}, requireAuth(api, auth))
}

func sessionCookie(value string, expires time.Time) http.Cookie {
	return http.Cookie{
		Name:     sessionCookieName,
		Value:    value,
		Path:     "/",
		HttpOnly: true,
		// Lax: sent on same-site requests of any method (our SPA and API
		// share an origin) and on top-level cross-site GET navigations,
		// but withheld from cross-site POST/fetch/XHR — the standard CSRF
		// mitigation for session cookies, and the browser default anyway.
		SameSite: http.SameSiteLaxMode,
		Expires:  expires,
	}
}
