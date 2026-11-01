package web

import (
	"context"
	"fmt"
	"maps"
	"net/http"
	"testing"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
)

// fakeAdmin stands in for the services behind the admin-facing routes:
// the admin panel, announcements, trivia and feedback. Each call is
// recorded; err is what every call that can fail answers with.
type fakeAdmin struct {
	callLog
	err error
}

func (f *fakeAdmin) Stats(context.Context, dbgen.User, time.Time) (service.AdminStats, error) {
	f.record("Stats")
	return service.AdminStats{AdminUserCountsRow: dbgen.AdminUserCountsRow{Total: 12}, SignupsPerWeek: []service.WeekCount{{Week: time.Date(2026, 10, 5, 0, 0, 0, 0, time.UTC), Signups: 3}}}, f.err
}

func (f *fakeAdmin) Users(_ context.Context, _ dbgen.User, search string, limit int32) ([]service.AdminUserRow, error) {
	f.record("Users", search, limit)
	return []service.AdminUserRow{{ID: mustID(testList), Username: "alice", Role: dbgen.UserRoleAdmin, Tricks: 4}}, f.err
}

func (f *fakeAdmin) SetBanned(_ context.Context, _ dbgen.User, id pgtype.UUID, banned bool) (dbgen.User, error) {
	f.record("SetBanned", id, banned)
	return dbgen.User{}, f.err
}

func (f *fakeAdmin) ResetPassword(_ context.Context, _ dbgen.User, id pgtype.UUID) (string, error) {
	f.record("ResetPassword", id)
	return "new-secret", f.err
}

func (f *fakeAdmin) Feedback(_ context.Context, _ dbgen.User, resolved bool, limit int32) ([]service.AdminFeedbackRow, error) {
	f.record("Feedback", resolved, limit)
	return []service.AdminFeedbackRow{{ID: mustID(testLog), Message: "nice", Page: "/help"}}, f.err
}

func (f *fakeAdmin) SetFeedbackResolved(_ context.Context, _ dbgen.User, id pgtype.UUID, resolved bool) error {
	f.record("SetFeedbackResolved", id, resolved)
	return f.err
}

func (f *fakeAdmin) Live(context.Context, dbgen.User, time.Time) ([]dbgen.Announcement, error) {
	f.record("Live")
	return []dbgen.Announcement{{ID: mustID(testList), Title: "Maintenance"}}, f.err
}

func (f *fakeAdmin) Dismiss(_ context.Context, _ dbgen.User, id pgtype.UUID) error {
	f.record("Dismiss", id)
	return f.err
}

func (f *fakeAdmin) All(_ context.Context, _ dbgen.User, limit int32) ([]service.AdminAnnouncementRow, error) {
	f.record("AllAnnouncements", limit)
	return []service.AdminAnnouncementRow{{ID: mustID(testList), Title: "Maintenance", Dismissals: 2}}, f.err
}

func (f *fakeAdmin) announcement(id pgtype.UUID) dbgen.Announcement {
	return dbgen.Announcement{ID: id, Title: "Maintenance"}
}

func (f *fakeAdmin) Submit(_ context.Context, user dbgen.User, id pgtype.UUID, fields service.FeedbackFields) (dbgen.Feedback, error) {
	f.record("Submit", id, user.ID.Valid, text(fields.Email), fields.Page, fields.UserAgent)
	return dbgen.Feedback{}, f.err
}

// announcements, trivia and the admin panel have methods of the same name
// (Create, Delete, Update); each gets its own fake over the shared log.
type fakeAnnouncements struct{ *fakeAdmin }

func (f fakeAnnouncements) Create(_ context.Context, _ dbgen.User, id pgtype.UUID, fields service.AnnouncementFields) (dbgen.Announcement, error) {
	f.record("CreateAnnouncement", id, fields.Title, fmt.Sprintf("untimed=%t", fields.PublishAt.IsZero()), fmt.Sprintf("expires=%t", fields.ExpiresAt != nil))
	return f.announcement(id), f.err
}

func (f fakeAnnouncements) Delete(_ context.Context, _ dbgen.User, id pgtype.UUID) error {
	f.record("DeleteAnnouncement", id)
	return f.err
}

type fakeTrivia struct{ *fakeAdmin }

func (f fakeTrivia) List(_ context.Context, notation string) ([]dbgen.Trivia, error) {
	f.record("ListTrivia", notation)
	return []dbgen.Trivia{{ID: mustID(testList), Notation: notation, Title: "Famous"}}, f.err
}

func (f fakeTrivia) Create(_ context.Context, _ dbgen.User, id pgtype.UUID, fields service.TriviaFields) (dbgen.Trivia, error) {
	f.record("CreateTrivia", id, fields.Notation, fields.Title)
	return dbgen.Trivia{ID: id, Notation: fields.Notation, Title: fields.Title}, f.err
}

func (f fakeTrivia) Update(_ context.Context, _ dbgen.User, id pgtype.UUID, fields service.TriviaFields) (dbgen.Trivia, error) {
	f.record("UpdateTrivia", id, fields.Title)
	return dbgen.Trivia{ID: id, Title: fields.Title}, f.err
}

func (f fakeTrivia) Delete(_ context.Context, _ dbgen.User, id pgtype.UUID) error {
	f.record("DeleteTrivia", id)
	return f.err
}

// TestAdminRoutes covers the admin panel's routes.
func TestAdminRoutes(t *testing.T) {
	for _, tc := range []struct {
		routeCase
		err error
	}{
		{routeCase: routeCase{name: "the numbers", method: http.MethodGet, path: "/admin/stats", status: http.StatusOK, calls: []string{"Stats"}}},
		{routeCase: routeCase{name: "the numbers for a user who is not an admin", method: http.MethodGet, path: "/admin/stats", status: http.StatusForbidden,
			calls: []string{"Stats"}}, err: service.ErrNotAdmin},
		{routeCase: routeCase{name: "the numbers signed out", method: http.MethodGet, path: "/admin/stats", noAuth: true, status: http.StatusUnauthorized}},
		{routeCase: routeCase{name: "the users", method: http.MethodGet, path: "/admin/users", status: http.StatusOK, calls: []string{"Users  200"}}},
		{routeCase: routeCase{name: "searching the users", method: http.MethodGet, path: "/admin/users?q=ali&limit=5", status: http.StatusOK, calls: []string{"Users ali 5"}}},
		{routeCase: routeCase{name: "too many users", method: http.MethodGet, path: "/admin/users?limit=501", status: http.StatusUnprocessableEntity, problem: "query.limit"}},
		{routeCase: routeCase{name: "banning", method: http.MethodPut, path: "/admin/users/" + testList + "/ban", status: http.StatusNoContent,
			calls: []string{"SetBanned " + testList + " true"}}},
		{routeCase: routeCase{name: "lifting a ban", method: http.MethodDelete, path: "/admin/users/" + testList + "/ban", status: http.StatusNoContent,
			calls: []string{"SetBanned " + testList + " false"}}},
		{routeCase: routeCase{name: "banning what is not there", method: http.MethodPut, path: "/admin/users/" + testList + "/ban", status: http.StatusNotFound,
			calls: []string{"SetBanned " + testList + " true"}}, err: service.ErrNotFound},
		{routeCase: routeCase{name: "resetting a password", method: http.MethodPost, path: "/admin/users/" + testList + "/password-reset", status: http.StatusOK,
			calls: []string{"ResetPassword " + testList}}},
		{routeCase: routeCase{name: "the feedback", method: http.MethodGet, path: "/admin/feedback", status: http.StatusOK, calls: []string{"Feedback false 200"}}},
		{routeCase: routeCase{name: "the feedback, resolved too", method: http.MethodGet, path: "/admin/feedback?resolved=true&limit=10", status: http.StatusOK,
			calls: []string{"Feedback true 10"}}},
		{routeCase: routeCase{name: "resolving feedback", method: http.MethodPut, path: "/admin/feedback/" + testLog + "/resolved", status: http.StatusNoContent,
			calls: []string{"SetFeedbackResolved " + testLog + " true"}}},
		{routeCase: routeCase{name: "reopening feedback", method: http.MethodDelete, path: "/admin/feedback/" + testLog + "/resolved", status: http.StatusNoContent,
			calls: []string{"SetFeedbackResolved " + testLog + " false"}}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &fakeAdmin{err: tc.err}
			tc.run(t, newTestAPI(t, func(api huma.API) { registerAdminRoutes(api, f, fakeAuth{}) }))
			assert.Equal(t, tc.calls, f.calls)
		})
	}
}

// TestAdminBodies checks what the admin panel is answered with.
func TestAdminBodies(t *testing.T) {
	api := newTestAPI(t, func(api huma.API) { registerAdminRoutes(api, &fakeAdmin{}, fakeAuth{}) })
	stats := decodeBody[map[string]any](t, requireOK(t, api.Get("/admin/stats", testSession)))
	assert.EqualValues(t, 12, stats["users"])
	assert.Len(t, stats["signups"], 1)
	users := decodeBody[[]map[string]any](t, requireOK(t, api.Get("/admin/users", testSession)))
	assert.Equal(t, true, users[0]["isAdmin"])
	reset := decodeBody[map[string]any](t, requireOK(t, api.Post("/admin/users/"+testList+"/password-reset", testSession)))
	assert.Equal(t, "new-secret", reset["password"])
}

// announce is the body of a request to announce something, with extra fields.
func announce(id, title, text string, extra map[string]any) map[string]any {
	body := map[string]any{"id": id, "title": title, "body": text}
	maps.Copy(body, extra)
	return body
}

// TestAnnouncementRoutes covers the announcement routes.
func TestAnnouncementRoutes(t *testing.T) {
	fresh := "01935f3b-7c4a-7def-8123-0123456789b4"
	for _, tc := range []struct {
		routeCase
		err error
	}{
		{routeCase: routeCase{name: "the live announcements", method: http.MethodGet, path: "/announcements", noAuth: true, status: http.StatusOK, calls: []string{"Live"}}},
		{routeCase: routeCase{name: "dismissing", method: http.MethodPut, path: "/announcements/" + testList + "/dismissed", status: http.StatusNoContent,
			calls: []string{"Dismiss " + testList}}},
		{routeCase: routeCase{name: "dismissing signed out", method: http.MethodPut, path: "/announcements/" + testList + "/dismissed", noAuth: true, status: http.StatusUnauthorized}},
		{routeCase: routeCase{name: "every announcement", method: http.MethodGet, path: "/admin/announcements", status: http.StatusOK, calls: []string{"AllAnnouncements 100"}}},
		{routeCase: routeCase{name: "every announcement, not as an admin", method: http.MethodGet, path: "/admin/announcements", status: http.StatusForbidden,
			calls: []string{"AllAnnouncements 100"}}, err: service.ErrNotAdmin},
		{routeCase: routeCase{name: "announcing now", method: http.MethodPost, path: "/admin/announcements", body: announce(fresh, "Maintenance", "soon", nil),
			status: http.StatusCreated, calls: []string{"CreateAnnouncement " + fresh + " Maintenance untimed=false expires=false"}}},
		{routeCase: routeCase{name: "announcing for a while", method: http.MethodPost, path: "/admin/announcements",
			body:   announce(fresh, "Maintenance", "", map[string]any{"publishAt": "2026-11-05T09:00:00Z", "expiresAt": "2026-11-06T09:00:00Z"}),
			status: http.StatusCreated, calls: []string{"CreateAnnouncement " + fresh + " Maintenance untimed=false expires=true"}}},
		{routeCase: routeCase{name: "announcing with no title", method: http.MethodPost, path: "/admin/announcements", body: announce(fresh, "", "", nil),
			status: http.StatusUnprocessableEntity, problem: "body.title"}},
		{routeCase: routeCase{name: "withdrawing", method: http.MethodDelete, path: "/admin/announcements/" + testList, status: http.StatusNoContent,
			calls: []string{"DeleteAnnouncement " + testList}}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &fakeAdmin{err: tc.err}
			tc.run(t, newTestAPI(t, func(api huma.API) { registerAnnouncementRoutes(api, fakeAnnouncements{f}, fakeAuth{}) }))
			assert.Equal(t, tc.calls, f.calls)
		})
	}
}

// TestTriviaRoutes covers the trivia routes.
func TestTriviaRoutes(t *testing.T) {
	fresh := "01935f3b-7c4a-7def-8123-0123456789b5"
	for _, tc := range []struct {
		routeCase
		err error
	}{
		{routeCase: routeCase{name: "the facts about a pattern", method: http.MethodGet, path: "/trivia?siteswap=5111", noAuth: true, status: http.StatusOK,
			calls: []string{"ListTrivia 5111"}}},
		{routeCase: routeCase{name: "facts about no pattern", method: http.MethodGet, path: "/trivia", noAuth: true, status: http.StatusUnprocessableEntity, problem: "query.siteswap"}},
		{routeCase: routeCase{name: "adding a fact", method: http.MethodPost, path: "/trivia", body: map[string]any{"id": fresh, "notation": "5111", "title": "Famous"},
			status: http.StatusCreated, calls: []string{"CreateTrivia " + fresh + " 5111 Famous"}}},
		{routeCase: routeCase{name: "adding a fact with no title", method: http.MethodPost, path: "/trivia", body: map[string]any{"id": fresh, "notation": "5111", "title": ""},
			status: http.StatusUnprocessableEntity, problem: "body.title"}},
		{routeCase: routeCase{name: "adding a fact the service refuses", method: http.MethodPost, path: "/trivia", body: map[string]any{"id": fresh, "notation": "5111", "title": "Famous"},
			status: http.StatusUnprocessableEntity, calls: []string{"CreateTrivia " + fresh + " 5111 Famous"}}, err: service.ErrInvalidTrivia},
		{routeCase: routeCase{name: "adding a fact, not as an admin", method: http.MethodPost, path: "/trivia", body: map[string]any{"id": fresh, "notation": "5111", "title": "Famous"},
			status: http.StatusForbidden, calls: []string{"CreateTrivia " + fresh + " 5111 Famous"}}, err: service.ErrNotAdmin},
		{routeCase: routeCase{name: "changing a fact", method: http.MethodPut, path: "/trivia/" + testList, body: map[string]any{"notation": "5111", "title": "Known"},
			status: http.StatusOK, calls: []string{"UpdateTrivia " + testList + " Known"}}},
		{routeCase: routeCase{name: "deleting a fact", method: http.MethodDelete, path: "/trivia/" + testList, status: http.StatusNoContent,
			calls: []string{"DeleteTrivia " + testList}}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &fakeAdmin{err: tc.err}
			tc.run(t, newTestAPI(t, func(api huma.API) { registerTriviaRoutes(api, fakeTrivia{f}, fakeAuth{}) }))
			assert.Equal(t, tc.calls, f.calls)
		})
	}
}

// TestFeedbackRoute covers sending feedback, which anyone may.
func TestFeedbackRoute(t *testing.T) {
	fresh := "01935f3b-7c4a-7def-8123-0123456789b6"
	send := map[string]any{"id": fresh, "message": "nice app", "page": "/help"}
	for _, tc := range []struct {
		routeCase
		err error
	}{
		{routeCase: routeCase{name: "signed in", method: http.MethodPost, path: "/feedback", body: send, status: http.StatusNoContent,
			calls: []string{"Submit " + fresh + " true - /help "}}},
		{routeCase: routeCase{name: "signed out, with an address", method: http.MethodPost, path: "/feedback", noAuth: true,
			body:   map[string]any{"id": fresh, "message": "nice app", "page": "/help", "email": "a@example.com"},
			status: http.StatusNoContent, calls: []string{"Submit " + fresh + " false a@example.com /help "}}},
		{routeCase: routeCase{name: "no message", method: http.MethodPost, path: "/feedback", body: map[string]any{"id": fresh, "message": "", "page": "/help"},
			status: http.StatusUnprocessableEntity, problem: "body.message"}},
		{routeCase: routeCase{name: "a message too long", method: http.MethodPost, path: "/feedback", body: map[string]any{"id": fresh, "message": string(make([]byte, 5001)), "page": "/"},
			status: http.StatusUnprocessableEntity, problem: "body.message"}},
		{routeCase: routeCase{name: "feedback the service refuses", method: http.MethodPost, path: "/feedback", body: send, status: http.StatusUnprocessableEntity,
			calls: []string{"Submit " + fresh + " true - /help "}}, err: service.ErrInvalidFeedback},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &fakeAdmin{err: tc.err}
			tc.run(t, newTestAPI(t, func(api huma.API) { registerFeedbackRoutes(api, f, fakeAuth{}) }))
			assert.Equal(t, tc.calls, f.calls)
		})
	}
}
