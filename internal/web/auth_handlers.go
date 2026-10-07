package web

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
)

type userOutput struct {
	Body struct {
		ID        string `json:"id" doc:"User id"`
		Email     string `json:"email" doc:"User email"`
		Username  string `json:"username" doc:"Public handle"`
		IsAdmin   bool   `json:"isAdmin" doc:"May use the admin panel"`
		CreatedAt string `json:"createdAt" doc:"When the account was created"`
	}
}

type loginOutput struct {
	SetCookie http.Cookie `header:"Set-Cookie"`
	Body      struct {
		ID    string `json:"id" doc:"User id"`
		Email string `json:"email" doc:"User email"`
	}
}

type credentialsInput struct {
	Body struct {
		Email    string `json:"email" format:"email" doc:"Account email"`
		Password string `json:"password" doc:"Account password"`
	}
}

type registerInput struct {
	Body struct {
		Email    string `json:"email" format:"email" doc:"Account email"`
		Username string `json:"username" doc:"Public handle: 4 to 20 letters, digits, dots, dashes, or underscores; unique"`
		Password string `json:"password" doc:"Account password"`
		// Opt-in, so false unless the user ticks it.
		NewsEmails bool `json:"newsEmails,omitempty" doc:"Email the user about news such as new features"`
	}
}

func loginResponse(user dbgen.User, token string) *loginOutput {
	resp := &loginOutput{}
	resp.SetCookie = sessionCookie(token, time.Now().Add(service.SessionTTL))
	resp.Body.ID = pgUUID(user.ID)
	resp.Body.Email = user.Email
	return resp
}

// registerAuthRoutes registers email/password auth, plus the deprecated
// passwordless dev login when devLogin is set.
func registerAuthRoutes(api huma.API, auth *service.AuthService, settings *service.SettingsService, devLogin bool) {
	huma.Post(api, "/auth/register", func(ctx context.Context, input *registerInput) (*loginOutput, error) {
		user, token, err := auth.Register(ctx, input.Body.Email, input.Body.Username, input.Body.Password)
		switch {
		case errors.Is(err, service.ErrEmailTaken):
			return nil, huma.Error409Conflict("an account with this email already exists")
		case errors.Is(err, service.ErrUsernameTaken):
			return nil, huma.Error409Conflict("this username is taken")
		case errors.Is(err, service.ErrWeakPassword), errors.Is(err, service.ErrInvalidUsername):
			return nil, huma.Error422UnprocessableEntity(err.Error())
		case err != nil:
			return nil, huma.Error500InternalServerError("failed to register", err)
		}
		if input.Body.NewsEmails {
			yes := true
			if _, err := settings.Update(ctx, user.ID, service.SettingsPatch{NewsEmails: &yes}); err != nil {
				return nil, huma.Error500InternalServerError("failed to save the news email setting", err)
			}
		}
		return loginResponse(user, token), nil
	})

	huma.Post(api, "/auth/login", func(ctx context.Context, input *credentialsInput) (*loginOutput, error) {
		user, token, err := auth.Login(ctx, input.Body.Email, input.Body.Password)
		switch {
		case errors.Is(err, service.ErrInvalidCredentials):
			return nil, huma.Error401Unauthorized("invalid email or password")
		case errors.Is(err, service.ErrBanned):
			return nil, huma.Error403Forbidden("this account has been suspended")
		case err != nil:
			return nil, huma.Error500InternalServerError("failed to log in", err)
		}
		return loginResponse(user, token), nil
	})

	if devLogin {
		huma.Register(api, huma.Operation{
			OperationID: "post-auth-dev-login",
			Method:      http.MethodPost,
			Path:        "/auth/dev-login",
			Summary:     "Passwordless dev login",
			Description: "Deprecated: log in with one of the seeded test users instead " +
				"(see internal/devseed). Only registered when DEV_LOGIN_ENABLED is set.",
			Deprecated: true,
		}, func(ctx context.Context, input *struct {
			Body struct {
				Email string `json:"email" format:"email" doc:"Email to log in as; creates the user if it doesn't exist yet"`
			}
		}) (*loginOutput, error) {
			user, token, err := auth.DevLogin(ctx, input.Body.Email) //nolint:staticcheck // the deprecated endpoint's own implementation
			if err != nil {
				return nil, huma.Error500InternalServerError("failed to log in", err)
			}
			return loginResponse(user, token), nil
		})
	}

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
		resp.Body.ID = pgUUID(user.ID)
		resp.Body.Email = user.Email
		resp.Body.Username = user.Username
		resp.Body.IsAdmin = user.Role == dbgen.UserRoleAdmin
		resp.Body.CreatedAt = pgTime(user.CreatedAt)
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
