package web

import (
	"context"
	"maps"
	"net/http"
	"testing"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
)

// fakeAccount stands in for the services behind the tag, rate, settings
// and auth routes, the small ones. Each call is recorded; err is what the
// first call a route makes answers with.
type fakeAccount struct {
	fakeAuth
	callLog
	err error
}

func (f *fakeAccount) Create(_ context.Context, _, id pgtype.UUID, name string, color *string) (dbgen.Tag, error) {
	f.record("CreateTag", id, name, text(color))
	return dbgen.Tag{ID: id, Name: name}, f.err
}

func (f *fakeAccount) ListForOwner(context.Context, pgtype.UUID) ([]dbgen.Tag, error) {
	f.record("ListTags")
	return []dbgen.Tag{{ID: mustID(testList), Name: "hard"}}, f.err
}

func (f *fakeAccount) ListForTrick(_ context.Context, trickID, _ pgtype.UUID) ([]dbgen.Tag, error) {
	f.record("ListTrickTags", trickID)
	return nil, f.err
}

func (f *fakeAccount) Assignments(context.Context, pgtype.UUID) ([]dbgen.ListTagAssignmentsRow, error) {
	f.record("Assignments")
	return []dbgen.ListTagAssignmentsRow{{TrickID: mustID(testTrick), TagID: mustID(testList)}}, f.err
}

func (f *fakeAccount) AssignToTrick(_ context.Context, trickID, tagID, _ pgtype.UUID) error {
	f.record("TagTrick", trickID, tagID)
	return f.err
}

func (f *fakeAccount) RemoveFromTrick(_ context.Context, trickID, tagID, _ pgtype.UUID) error {
	f.record("UntagTrick", trickID, tagID)
	return f.err
}

func (f *fakeAccount) Update(_ context.Context, _, id pgtype.UUID, p service.TagPatch) (dbgen.Tag, error) {
	f.record("UpdateTag", id, text(p.Name), text(p.Color))
	return dbgen.Tag{ID: id}, f.err
}

func (f *fakeAccount) Delete(_ context.Context, _, id pgtype.UUID) error {
	f.record("DeleteTag", id)
	return f.err
}

// fakeRates, fakeSettings and fakeAuthService are the other services,
// apart from the tag service, whose method names they share.
type fakeRates struct{ *fakeAccount }

func (f fakeRates) rate() service.TrickRate {
	return service.TrickRate{CatchesPerMinute: 240, Source: service.RateSourceManual, Manual: 240}
}

func (f fakeRates) Get(_ context.Context, _, trickID pgtype.UUID) (service.TrickRate, error) {
	f.record("GetRate", trickID)
	return f.rate(), f.err
}

func (f fakeRates) Set(_ context.Context, _, trickID pgtype.UUID, perMinute float64) (service.TrickRate, error) {
	f.record("SetRate", trickID, perMinute)
	return f.rate(), f.err
}

func (f fakeRates) Clear(_ context.Context, _, trickID pgtype.UUID) (service.TrickRate, error) {
	f.record("ClearRate", trickID)
	return service.TrickRate{}, f.err
}

type fakeSettings struct{ *fakeAccount }

func (f fakeSettings) Get(context.Context, pgtype.UUID) (service.Settings, error) {
	f.record("GetSettings")
	return service.Settings{ColorScheme: dbgen.ColorSchemeAuto, SnoozeDays: 7}, f.err
}

func (f fakeSettings) Update(_ context.Context, _ pgtype.UUID, p service.SettingsPatch) (service.Settings, error) {
	scheme := "-"
	if p.ColorScheme != nil {
		scheme = string(*p.ColorScheme)
	}
	f.record("UpdateSettings", scheme, p.SnoozeDays != nil, p.NewsEmails != nil)
	return service.Settings{ColorScheme: dbgen.ColorSchemeAuto, SnoozeDays: 7}, f.err
}

// TestTagRoutes covers how each tag route reads its request.
func TestTagRoutes(t *testing.T) {
	const trick = "/tricks/" + testTrick
	for _, tc := range []struct {
		routeCase
		err error
	}{
		{routeCase: routeCase{name: "the tags", method: http.MethodGet, path: "/tags", status: http.StatusOK, calls: []string{"ListTags"}}},
		{routeCase: routeCase{name: "the tags signed out", method: http.MethodGet, path: "/tags", noAuth: true, status: http.StatusUnauthorized}},
		{routeCase: routeCase{name: "the assignments", method: http.MethodGet, path: "/tags/assignments", status: http.StatusOK, calls: []string{"Assignments"}}},
		{routeCase: routeCase{name: "creating a tag", method: http.MethodPost, path: "/tags", body: map[string]any{"id": testList, "name": "hard", "color": "red"},
			status: http.StatusCreated, calls: []string{"CreateTag " + testList + " hard red"}}},
		{routeCase: routeCase{name: "creating a tag with no colour", method: http.MethodPost, path: "/tags", body: map[string]any{"id": testList, "name": "hard"},
			status: http.StatusCreated, calls: []string{"CreateTag " + testList + " hard -"}}},
		{routeCase: routeCase{name: "creating a tag with no name", method: http.MethodPost, path: "/tags", body: map[string]any{"id": testList, "name": ""},
			status: http.StatusUnprocessableEntity, problem: "body.name"}},
		{routeCase: routeCase{name: "creating a tag under a v4 id", method: http.MethodPost, path: "/tags", body: map[string]any{"id": testV4, "name": "x"},
			status: http.StatusUnprocessableEntity, problem: "body.id"}},
		{routeCase: routeCase{name: "creating a tag whose name is in use", method: http.MethodPost, path: "/tags", body: map[string]any{"id": testList, "name": "hard"},
			status: http.StatusConflict, calls: []string{"CreateTag " + testList + " hard -"}}, err: service.ErrTagNameTaken},
		{routeCase: routeCase{name: "a tag with a colour that is not one", method: http.MethodPost, path: "/tags", body: map[string]any{"id": testList, "name": "hard", "color": "plaid"},
			status: http.StatusUnprocessableEntity, calls: []string{"CreateTag " + testList + " hard plaid"}}, err: service.ErrInvalidTagColor},
		{routeCase: routeCase{name: "a trick's tags", method: http.MethodGet, path: trick + "/tags", status: http.StatusOK, calls: []string{"ListTrickTags " + testTrick}}},
		{routeCase: routeCase{name: "tagging a trick", method: http.MethodPost, path: trick + "/tags/" + testList, status: http.StatusNoContent,
			calls: []string{"TagTrick " + testTrick + " " + testList}}},
		{routeCase: routeCase{name: "untagging a trick", method: http.MethodDelete, path: trick + "/tags/" + testList, status: http.StatusNoContent,
			calls: []string{"UntagTrick " + testTrick + " " + testList}}},
		{routeCase: routeCase{name: "a tag id that is not a uuid", method: http.MethodPost, path: trick + "/tags/hard", status: http.StatusUnprocessableEntity, problem: "path.tagId"}},
		{routeCase: routeCase{name: "renaming a tag", method: http.MethodPatch, path: "/tags/" + testList, body: map[string]any{"name": "easy", "color": ""},
			status: http.StatusOK, calls: []string{"UpdateTag " + testList + " easy "}}},
		{routeCase: routeCase{name: "changing nothing about a tag", method: http.MethodPatch, path: "/tags/" + testList, body: map[string]any{},
			status: http.StatusOK, calls: []string{"UpdateTag " + testList + " - -"}}},
		{routeCase: routeCase{name: "changing a system tag", method: http.MethodPatch, path: "/tags/" + testList, body: map[string]any{"name": "easy"},
			status: http.StatusForbidden, calls: []string{"UpdateTag " + testList + " easy -"}}, err: service.ErrForbidden},
		{routeCase: routeCase{name: "deleting a tag", method: http.MethodDelete, path: "/tags/" + testList, status: http.StatusNoContent, calls: []string{"DeleteTag " + testList}}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &fakeAccount{err: tc.err}
			tc.run(t, newTestAPI(t, func(api huma.API) { registerTagRoutes(api, f, f) }))
			assert.Equal(t, tc.calls, f.calls)
		})
	}

	t.Run("an assignment names its trick and tag", func(t *testing.T) {
		f := &fakeAccount{}
		api := newTestAPI(t, func(api huma.API) { registerTagRoutes(api, f, f) })
		got := decodeBody[[]map[string]any](t, requireOK(t, api.Get("/tags/assignments", testSession)))
		assert.Equal(t, []map[string]any{{trickIDKey: testTrick, "tagId": testList}}, got)
	})
}

// TestRateRoutes covers the rate routes.
func TestRateRoutes(t *testing.T) {
	const path = "/tricks/" + testTrick + "/rate"
	for _, tc := range []struct {
		routeCase
		err error
	}{
		{routeCase: routeCase{name: "a rate", method: http.MethodGet, path: path, status: http.StatusOK, calls: []string{"GetRate " + testTrick}}},
		{routeCase: routeCase{name: "a rate of a trick that is not readable", method: http.MethodGet, path: path, status: http.StatusNotFound,
			calls: []string{"GetRate " + testTrick}}, err: service.ErrNotFound},
		{routeCase: routeCase{name: "a rate signed out", method: http.MethodGet, path: path, noAuth: true, status: http.StatusUnauthorized}},
		{routeCase: routeCase{name: "setting a rate", method: http.MethodPut, path: path, body: map[string]any{"catchesPerMinute": 240},
			status: http.StatusOK, calls: []string{"SetRate " + testTrick + " 240"}}},
		{routeCase: routeCase{name: "a rate too slow", method: http.MethodPut, path: path, body: map[string]any{"catchesPerMinute": 9},
			status: http.StatusUnprocessableEntity, problem: "body.catchesPerMinute"}},
		{routeCase: routeCase{name: "a rate too fast", method: http.MethodPut, path: path, body: map[string]any{"catchesPerMinute": 1201},
			status: http.StatusUnprocessableEntity, problem: "body.catchesPerMinute"}},
		{routeCase: routeCase{name: "a rate the service refuses", method: http.MethodPut, path: path, body: map[string]any{"catchesPerMinute": 240},
			status: http.StatusUnprocessableEntity, calls: []string{"SetRate " + testTrick + " 240"}}, err: service.ErrRateOutOfRange},
		{routeCase: routeCase{name: "clearing a rate", method: http.MethodDelete, path: path, status: http.StatusOK, calls: []string{"ClearRate " + testTrick}}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &fakeAccount{err: tc.err}
			tc.run(t, newTestAPI(t, func(api huma.API) { registerRateRoutes(api, fakeRates{f}, f) }))
			assert.Equal(t, tc.calls, f.calls)
		})
	}
}

// TestTrickRateBody checks absent rates are null, and a manual one is
// the rate in force.
func TestTrickRateBody(t *testing.T) {
	f := &fakeAccount{}
	api := newTestAPI(t, func(api huma.API) { registerRateRoutes(api, fakeRates{f}, f) })
	set := decodeBody[map[string]any](t, requireOK(t, api.Get("/tricks/"+testTrick+"/rate", testSession)))
	assert.InDelta(t, 240, set["catchesPerMinute"], 1e-9)
	assert.Nil(t, set["pattern"])
	assert.Equal(t, "manual", set["source"])
	cleared := decodeBody[map[string]any](t, requireOK(t, api.Delete("/tricks/"+testTrick+"/rate", testSession)))
	assert.Nil(t, cleared["catchesPerMinute"])
}

// TestSettingsRoutes covers the settings routes.
func TestSettingsRoutes(t *testing.T) {
	for _, tc := range []struct {
		routeCase
		err error
	}{
		{routeCase: routeCase{name: "the settings", method: http.MethodGet, path: "/settings", status: http.StatusOK, calls: []string{"GetSettings"}}},
		{routeCase: routeCase{name: "the settings signed out", method: http.MethodGet, path: "/settings", noAuth: true, status: http.StatusUnauthorized}},
		{routeCase: routeCase{name: "changing some", method: http.MethodPatch, path: "/settings", body: map[string]any{"colorScheme": "dark", "snoozeDays": 14},
			status: http.StatusOK, calls: []string{"UpdateSettings dark true false"}}},
		{routeCase: routeCase{name: "changing none", method: http.MethodPatch, path: "/settings", body: map[string]any{"newsEmails": true},
			status: http.StatusOK, calls: []string{"UpdateSettings - false true"}}},
		{routeCase: routeCase{name: "a scheme that is not one", method: http.MethodPatch, path: "/settings", body: map[string]any{"colorScheme": "neon"},
			status: http.StatusUnprocessableEntity, problem: "body.colorScheme"}},
		{routeCase: routeCase{name: "snoozing for a year and a day", method: http.MethodPatch, path: "/settings", body: map[string]any{"snoozeDays": 366},
			status: http.StatusUnprocessableEntity, problem: "body.snoozeDays"}},
		{routeCase: routeCase{name: "snoozing for no time", method: http.MethodPatch, path: "/settings", body: map[string]any{"snoozeDays": 0},
			status: http.StatusUnprocessableEntity, problem: "body.snoozeDays"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &fakeAccount{err: tc.err}
			tc.run(t, newTestAPI(t, func(api huma.API) { registerSettingsRoutes(api, fakeSettings{f}, f) }))
			assert.Equal(t, tc.calls, f.calls)
		})
	}
}

// fakeAuthService is the auth service, whose sessions it knows by the one
// token fakeAuth takes.
type fakeAuthService struct {
	fakeAuth
	*fakeAccount
	registerErr, loginErr, logoutErr, settingsErr error // settingsErr is the settings service's
}

func (f fakeAuthService) Register(_ context.Context, email, username, _ string) (dbgen.User, string, error) {
	f.record("Register", email, username)
	return dbgen.User{ID: testUser, Email: pgtype.Text{String: email, Valid: true}, Username: username}, "token", f.registerErr
}

func (f fakeAuthService) Login(_ context.Context, email, _ string) (dbgen.User, string, error) {
	f.record("Login", email)
	return dbgen.User{ID: testUser, Email: pgtype.Text{String: email, Valid: true}}, "token", f.loginErr
}

func (f fakeAuthService) CreateGuest(context.Context) (dbgen.User, string, error) {
	f.record("CreateGuest")
	return dbgen.User{ID: testUser, Username: "guest-abcd1234", IsGuest: true}, "guest-token", f.registerErr
}

func (f fakeAuthService) Upgrade(_ context.Context, _ string, _ pgtype.UUID, email, username, _ string) (dbgen.User, string, error) {
	f.record("Upgrade", email, username)
	return dbgen.User{ID: testUser, Email: pgtype.Text{String: email, Valid: true}, Username: username}, "account-token", f.registerErr
}

func (f fakeAuthService) Adopt(_ context.Context, _, _ pgtype.UUID) error {
	f.record("Adopt")
	return f.registerErr
}

func (f fakeAuthService) Discard(_ context.Context, _ pgtype.UUID) error {
	f.record("Discard")
	return f.registerErr
}

func (f fakeAuthService) Logout(_ context.Context, token string) error {
	f.record("Logout", token)
	return f.logoutErr
}

func newAuthAPI(t *testing.T, f fakeAuthService) humatest.TestAPI {
	return newTestAPI(t, func(api huma.API) {
		registerAuthRoutes(api, f, fakeSettings{f.fakeAccount}, f)
	})
}

// TestAuthRoutes covers how each auth route reads its request and how a
// service's error becomes a status.
func TestAuthRoutes(t *testing.T) {
	var (
		register = map[string]any{"email": "a@example.com", "username": "alice", "password": "correct horse battery"}
		login    = map[string]any{"email": "a@example.com", "password": "correct horse battery"}
		with     = func(k string, v any) map[string]any {
			out := map[string]any{}
			maps.Copy(out, register)
			out[k] = v
			return out
		}
	)
	for _, tc := range []struct {
		routeCase
		f fakeAuthService
	}{
		{routeCase: routeCase{name: "registering", method: http.MethodPost, path: "/auth/register", body: register, noAuth: true,
			status: http.StatusOK, calls: []string{"Register a@example.com alice"}}},
		{routeCase: routeCase{name: "registering for the news", method: http.MethodPost, path: "/auth/register", body: with("newsEmails", true), noAuth: true,
			status: http.StatusOK, calls: []string{"Register a@example.com alice", "UpdateSettings - false true"}}},
		{routeCase: routeCase{name: "registering, the news setting failing", method: http.MethodPost, path: "/auth/register", body: with("newsEmails", true), noAuth: true,
			status: http.StatusInternalServerError, calls: []string{"Register a@example.com alice", "UpdateSettings - false true"}},
			f: fakeAuthService{settingsErr: errBoom}},
		{routeCase: routeCase{name: "an email that is not one", method: http.MethodPost, path: "/auth/register", body: with("email", "alice"), noAuth: true,
			status: http.StatusUnprocessableEntity, problem: "body.email"}},
		{routeCase: routeCase{name: "an email in use", method: http.MethodPost, path: "/auth/register", body: register, noAuth: true,
			status: http.StatusConflict, calls: []string{"Register a@example.com alice"}}, f: fakeAuthService{registerErr: service.ErrEmailTaken}},
		{routeCase: routeCase{name: "a username in use", method: http.MethodPost, path: "/auth/register", body: register, noAuth: true,
			status: http.StatusConflict, calls: []string{"Register a@example.com alice"}}, f: fakeAuthService{registerErr: service.ErrUsernameTaken}},
		{routeCase: routeCase{name: "a weak password", method: http.MethodPost, path: "/auth/register", body: register, noAuth: true,
			status: http.StatusUnprocessableEntity, calls: []string{"Register a@example.com alice"}}, f: fakeAuthService{registerErr: service.ErrWeakPassword}},
		{routeCase: routeCase{name: "a reserved username", method: http.MethodPost, path: "/auth/register", body: register, noAuth: true,
			status: http.StatusUnprocessableEntity, calls: []string{"Register a@example.com alice"}}, f: fakeAuthService{registerErr: service.ErrReservedUsername}},
		{routeCase: routeCase{name: "registering fails", method: http.MethodPost, path: "/auth/register", body: register, noAuth: true,
			status: http.StatusInternalServerError, calls: []string{"Register a@example.com alice"}}, f: fakeAuthService{registerErr: errBoom}},

		{routeCase: routeCase{name: "starting as a guest", method: http.MethodPost, path: "/auth/guest", noAuth: true,
			status: http.StatusOK, calls: []string{"CreateGuest"}}},
		{routeCase: routeCase{name: "upgrading a guest", method: http.MethodPost, path: "/auth/upgrade", body: register,
			status: http.StatusOK, calls: []string{"Upgrade a@example.com alice"}}},
		{routeCase: routeCase{name: "upgrading, an email in use", method: http.MethodPost, path: "/auth/upgrade", body: register,
			status: http.StatusConflict, calls: []string{"Upgrade a@example.com alice"}}, f: fakeAuthService{registerErr: service.ErrEmailTaken}},
		{routeCase: routeCase{name: "upgrading an account that is no guest", method: http.MethodPost, path: "/auth/upgrade", body: register,
			status: http.StatusConflict, calls: []string{"Upgrade a@example.com alice"}}, f: fakeAuthService{registerErr: service.ErrNotGuest}},
		{routeCase: routeCase{name: "upgrading signed out", method: http.MethodPost, path: "/auth/upgrade", body: register, noAuth: true,
			status: http.StatusUnauthorized}},

		{routeCase: routeCase{name: "logging in", method: http.MethodPost, path: "/auth/login", body: login, noAuth: true,
			status: http.StatusOK, calls: []string{"Login a@example.com"}}},
		{routeCase: routeCase{name: "a wrong password", method: http.MethodPost, path: "/auth/login", body: login, noAuth: true,
			status: http.StatusUnauthorized, calls: []string{"Login a@example.com"}}, f: fakeAuthService{loginErr: service.ErrInvalidCredentials}},
		{routeCase: routeCase{name: "a banned user", method: http.MethodPost, path: "/auth/login", body: login, noAuth: true,
			status: http.StatusForbidden, calls: []string{"Login a@example.com"}}, f: fakeAuthService{loginErr: service.ErrBanned}},
		{routeCase: routeCase{name: "logging in fails", method: http.MethodPost, path: "/auth/login", body: login, noAuth: true,
			status: http.StatusInternalServerError, calls: []string{"Login a@example.com"}}, f: fakeAuthService{loginErr: errBoom}},

		{routeCase: routeCase{name: "logging out", method: http.MethodPost, path: "/auth/logout", status: http.StatusNoContent, calls: []string{"Logout valid"}}},
		{routeCase: routeCase{name: "logging out fails", method: http.MethodPost, path: "/auth/logout", status: http.StatusInternalServerError,
			calls: []string{"Logout valid"}}, f: fakeAuthService{logoutErr: errBoom}},
		{routeCase: routeCase{name: "logging out signed out", method: http.MethodPost, path: "/auth/logout", noAuth: true, status: http.StatusUnauthorized}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := tc.f
			f.fakeAccount = &fakeAccount{err: tc.f.settingsErr}
			tc.run(t, newAuthAPI(t, f))
			assert.Equal(t, tc.calls, f.calls)
		})
	}
}

// TestSessionCookie checks logging in sets the session cookie, and logging
// out expires it.
func TestSessionCookie(t *testing.T) {
	f := fakeAuthService{fakeAccount: &fakeAccount{}}
	api := newAuthAPI(t, f)
	resp := api.Post("/auth/login", map[string]any{"email": "a@example.com", "password": "correct horse battery"})
	require.Equal(t, http.StatusOK, resp.Code, "body: %s", resp.Body.String())
	cookie := resp.Result().Cookies()[0]
	assert.Equal(t, "session", cookie.Name)
	assert.Equal(t, "token", cookie.Value)
	assert.True(t, cookie.HttpOnly)

	out := api.Post("/auth/logout", testSession)
	cleared := out.Result().Cookies()[0]
	assert.Empty(t, cleared.Value)
	assert.True(t, cleared.Expires.Before(cookie.Expires))
}

// TestCurrentUser checks who-am-I answers with the user, or with no
// content for a visitor.
func TestCurrentUser(t *testing.T) {
	api := newAuthAPI(t, fakeAuthService{fakeAccount: &fakeAccount{}})
	assert.Equal(t, http.StatusNoContent, api.Get("/auth/me").Code)
	me := decodeBody[map[string]any](t, requireOK(t, api.Get("/auth/me", testSession)))
	assert.Equal(t, testUser, mustID(me["id"].(string)))
	assert.Equal(t, false, me["isAdmin"])
}
