package web

import (
	"context"
	"errors"
	"net/http"
	"os"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/gottschali/go-juggle/internal/apiwire"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/limits"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

// userOutput is the session's user, or no content (204) for a visitor
// without one: not being logged in is an ordinary answer to "who am I",
// not an error, so it costs the signed-out landing page no failed request.
type userOutput struct {
	Status int
	Body   *userBody
}

// userBody is the session's user on the wire (internal/apiwire).
type userBody = apiwire.UserOutputBody

type loginOutput struct {
	SetCookie http.Cookie `header:"Set-Cookie"`
	Body      apiwire.LoginOutputBody
}

type credentialsInput struct {
	Body apiwire.CredentialsInputBody
}

type registerInput struct {
	Body struct {
		Email    string `json:"email" format:"email" doc:"Account email"`
		Username string `json:"username" pattern:"^[A-Za-z0-9_.-]+$" minLength:"4" maxLength:"20" patternDescription:"letters, digits, dots, dashes, or underscores" doc:"Public handle: 4 to 20 letters, digits, dots, dashes, or underscores; unique"`
		Password string `json:"password" doc:"Account password"`
		// Opt-in, so false unless the user ticks it.
		NewsEmails bool `json:"newsEmails,omitempty" doc:"Email the user about news such as new features"`
	}
}

func loginResponse(user dbgen.User, token string) *loginOutput {
	resp := &loginOutput{}
	resp.SetCookie = sessionCookie(token, time.Now().Add(service.SessionTTLFor(user)))
	resp.Body.ID = ID(user.ID)
	resp.Body.Email = user.Email.String
	return resp
}

// authService is what the auth routes need of service.AuthService.
type authService interface {
	authenticator
	Register(ctx context.Context, email, username, password string) (dbgen.User, string, error)
	Login(ctx context.Context, email, password string) (dbgen.User, string, error)
	Logout(ctx context.Context, token string) error
	LogoutEverywhere(ctx context.Context, user dbgen.User) error
	CreateGuest(ctx context.Context) (dbgen.User, string, error)
	Upgrade(ctx context.Context, token string, guest pgtype.UUID, email, username, password string) (dbgen.User, string, error)
}

// guestMerger is what the auth routes need of service.GuestMergeService.
type guestMerger interface {
	Adopt(ctx context.Context, guest, account pgtype.UUID) error
	Discard(ctx context.Context, guest pgtype.UUID) error
}

// accountErr is the status of a failed register or upgrade: what the user
// can fix, or a 500 saying what was being done.
func accountErr(err error, what string) error {
	switch {
	case errors.Is(err, service.ErrNotGuest):
		return huma.Error409Conflict("this account is not a guest")
	case errors.Is(err, service.ErrEmailTaken):
		return huma.Error409Conflict("an account with this email already exists")
	case errors.Is(err, service.ErrUsernameTaken):
		return huma.Error409Conflict("this username is taken")
	case errors.Is(err, service.ErrWeakPassword), errors.Is(err, service.ErrInvalidUsername),
		errors.Is(err, service.ErrReservedUsername):
		return huma.Error422UnprocessableEntity(err.Error())
	}
	return huma.Error500InternalServerError(what, err)
}

// loginErr is the status of a failed login, which says no more about which
// accounts exist than the service does.
func loginErr(err error) error {
	if _, ok := errors.AsType[limits.RateError](err); ok {
		return serviceErrStatus(err)
	}
	switch {
	case errors.Is(err, service.ErrInvalidCredentials):
		return huma.Error401Unauthorized("invalid email or password")
	case errors.Is(err, service.ErrBanned):
		return huma.Error403Forbidden("this account has been suspended")
	}
	return huma.Error500InternalServerError("failed to log in", err)
}

// mergeGuest hands what guest made to the account it just logged in to,
// with keep, or drops it. The login made a session of its own; one left
// behind by a merge that fails expires unused, which is harmless.
func mergeGuest(ctx context.Context, guests guestMerger, guest, account dbgen.User, keep bool) error {
	var err error
	if keep {
		err = guests.Adopt(ctx, guest.ID, account.ID)
	} else {
		err = guests.Discard(ctx, guest.ID)
	}
	switch {
	case errors.Is(err, service.ErrNotGuest), errors.Is(err, service.ErrGuestMergeSelf):
		// A double submit: the first request already took the guest.
		return huma.Error409Conflict("this account is not a guest")
	case err != nil:
		return serviceErrStatus(err)
	}
	return nil
}

// saveNewsEmails opts a new account in to news emails, as it asked.
func saveNewsEmails(ctx context.Context, settings settingsService, user pgtype.UUID) error {
	yes := true
	if _, err := settings.Update(ctx, user, service.SettingsPatch{NewsEmails: &yes}); err != nil {
		return huma.Error500InternalServerError("failed to save the news email setting", err)
	}
	return nil
}

// registerAuthRoutes registers the email/password auth endpoints.
func registerAuthRoutes(api huma.API, auth authService, settings settingsService, guests guestMerger) {
	api = tagged(api, "Auth")
	// Each budget is shared by the routes that do the same thing.
	registrationLimit := networkRateLimit(api, limits.Registration)
	logins := newLimitedLogins(auth)

	huma.Register(api, huma.Operation{
		OperationID: "register",
		Method:      http.MethodPost,
		Path:        "/auth/register",
		Summary:     "Create an account and log in",
		Middlewares: registrationLimit,
	}, func(ctx context.Context, input *registerInput) (*loginOutput, error) {
		user, token, err := auth.Register(ctx, input.Body.Email, input.Body.Username, input.Body.Password)
		if err != nil {
			return nil, accountErr(err, "failed to register")
		}
		if input.Body.NewsEmails {
			if err := saveNewsEmails(ctx, settings, user.ID); err != nil {
				return nil, err
			}
		}
		return loginResponse(user, token), nil
	})

	// A visitor's first write: a user with no email or password, signed in by
	// the cookie alone. Called with a session already, it answers with that
	// user, so a retried or doubled call makes one guest.

	huma.Register(api, huma.Operation{
		OperationID: "create-guest",
		Method:      http.MethodPost,
		Path:        "/auth/guest",
		Summary:     "Start as a guest",
		Description: "Creates a guest account for the first write of a visitor and signs it in. A guest has no email or password until it is upgraded (`/auth/upgrade`); its data is kept by the session cookie alone.",
		Middlewares: append(optionalAuth(auth), networkRateLimit(api, limits.GuestCreation)...),
	}, func(ctx context.Context, input *struct {
		Session string `cookie:"session"`
	}) (*loginOutput, error) {
		if user, ok := UserFromContext(ctx); ok {
			return loginResponse(user, input.Session), nil
		}
		user, token, err := auth.CreateGuest(ctx)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to start as a guest", err)
		}
		return loginResponse(user, token), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "upgrade-guest",
		Method:      http.MethodPost,
		Path:        "/auth/upgrade",
		Summary:     "Make a guest an account",
		Description: "Sets an email, a username and a password on the signed-in guest. Everything it made stays where it is.",
		Middlewares: append(requireAuth(api, auth), registrationLimit...),
	}, func(ctx context.Context, input *struct {
		Session string `cookie:"session"`
		Body    struct {
			Email      string `json:"email" format:"email" doc:"Account email"`
			Username   string `json:"username" pattern:"^[A-Za-z0-9_.-]+$" minLength:"4" maxLength:"20" patternDescription:"letters, digits, dots, dashes, or underscores" doc:"Public handle: 4 to 20 letters, digits, dots, dashes, or underscores; unique"`
			Password   string `json:"password" doc:"Account password"`
			NewsEmails bool   `json:"newsEmails,omitempty" doc:"Email the user about news such as new features"`
		}
	}) (*loginOutput, error) {
		user, newToken, err := auth.Upgrade(ctx, input.Session, currentUser(ctx).ID, input.Body.Email, input.Body.Username, input.Body.Password)
		if err != nil {
			return nil, accountErr(err, "failed to upgrade")
		}
		if input.Body.NewsEmails {
			if err := saveNewsEmails(ctx, settings, user.ID); err != nil {
				return nil, err
			}
		}
		return loginResponse(user, newToken), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "merge-guest",
		Method:      http.MethodPost,
		Path:        "/auth/merge-guest",
		Summary:     "Log a guest into an existing account",
		Description: "Logs the signed-in guest into an existing account. With `keep`, everything the guest made moves to the account (a trick both have becomes one, the account's settings stay); without it the guest's data is dropped. Either way the guest is gone and the response signs in the account.",
		Middlewares: append(requireAuth(api, auth), withClientIP),
	}, func(ctx context.Context, input *struct {
		Body struct {
			Email    string `json:"email" format:"email" doc:"Account email"`
			Password string `json:"password" doc:"Account password"`
			Keep     bool   `json:"keep" doc:"Move what the guest made to the account, rather than dropping it"`
		}
	}) (*loginOutput, error) {
		guest := currentUser(ctx)
		if !guest.IsGuest {
			return nil, huma.Error409Conflict("this account is not a guest")
		}
		user, token, err := logins.Login(ctx, input.Body.Email, input.Body.Password)
		if err != nil {
			return nil, loginErr(err)
		}
		if err := mergeGuest(ctx, guests, guest, user, input.Body.Keep); err != nil {
			return nil, err
		}
		return loginResponse(user, token), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "login",
		Method:      http.MethodPost,
		Path:        "/auth/login",
		Summary:     "Log in",
		Middlewares: huma.Middlewares{withClientIP},
	}, func(ctx context.Context, input *credentialsInput) (*loginOutput, error) {
		user, token, err := logins.Login(ctx, input.Body.Email, input.Body.Password)
		if err != nil {
			return nil, loginErr(err)
		}
		return loginResponse(user, token), nil
	})

	type logoutOutput struct {
		SetCookie http.Cookie `header:"Set-Cookie"`
	}
	// The cookie is taken as a string, not an http.Cookie: huma 2.35.0's
	// header-parsing fix documents an http.Cookie input field with the Go
	// struct's shape, which would put net/http's Cookie (Domain, MaxAge,
	// Partitioned, ...) into the public spec for what is a string on the
	// wire. Only the value is used either way.
	huma.Register(api, huma.Operation{
		OperationID: "logout",
		Method:      http.MethodPost,
		Path:        "/auth/logout",
		Summary:     "Log out",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Session string `cookie:"session"`
	}) (*logoutOutput, error) {
		if input.Session != "" {
			if err := auth.Logout(ctx, input.Session); err != nil {
				return nil, huma.Error500InternalServerError("failed to log out", err)
			}
		}
		resp := &logoutOutput{}
		resp.SetCookie = sessionCookie("", time.Unix(0, 0))
		return resp, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "logout-everywhere",
		Method:      http.MethodPost,
		Path:        "/auth/logout-everywhere",
		Summary:     "Log out everywhere",
		Description: "Ends every session of the account, this one included: on each device, and the tokens apps were given. Not for a guest, whose session is the only key to its data.",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*logoutOutput, error) {
		if err := auth.LogoutEverywhere(ctx, currentUser(ctx)); err != nil {
			return nil, serviceErrStatus(err)
		}
		resp := &logoutOutput{}
		resp.SetCookie = sessionCookie("", time.Unix(0, 0))
		return resp, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "get-current-user",
		Method:      http.MethodGet,
		Path:        "/auth/me",
		Summary:     "Get the logged-in user",
		Middlewares: optionalAuth(auth),
		Responses: map[string]*huma.Response{
			"204": {Description: "Not logged in"},
		},
	}, func(ctx context.Context, _ *struct{}) (*userOutput, error) {
		user, ok := UserFromContext(ctx)
		if !ok {
			return &userOutput{Status: http.StatusNoContent}, nil
		}
		return &userOutput{Status: http.StatusOK, Body: &userBody{
			ID:        ID(user.ID),
			Email:     user.Email.String,
			IsGuest:   user.IsGuest,
			Username:  user.Username,
			IsAdmin:   user.Role == dbgen.UserRoleAdmin,
			CreatedAt: Time(user.CreatedAt),
		}}, nil
	})
}

// insecureCookies allows the session cookie to be sent over plain HTTP.
// Local development does not need it, as browsers count http://localhost as
// a secure context and send Secure cookies to it anyway; it is for the
// cases that are not localhost, such as reaching a dev server over a LAN
// IP or driving the API with a curl cookie jar. Every real deployment is
// HTTPS and must leave it unset.
var insecureCookies = os.Getenv("INSECURE_COOKIES") != ""

func sessionCookie(value string, expires time.Time) http.Cookie {
	return http.Cookie{
		Name:     sessionCookieName,
		Value:    value,
		Path:     "/",
		HttpOnly: true,
		// Without this the long-lived session token travels in cleartext on
		// any plain-HTTP request to the domain (a typed URL, a stale
		// bookmark, an attacker-forced http:// subresource), where it can
		// be read off the wire and replayed.
		Secure: !insecureCookies,
		// Lax: sent on same-site requests of any method (our SPA and API
		// share an origin) and on top-level cross-site GET navigations,
		// but withheld from cross-site POST/fetch/XHR — the standard CSRF
		// mitigation for session cookies, and the browser default anyway.
		SameSite: http.SameSiteLaxMode,
		Expires:  expires,
	}
}
