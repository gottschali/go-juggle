package web

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
)

// reviewFakes stands in for the review service, the session service's
// constraints, and the plan service's view of an entry. Each call is
// recorded; err is what the review service answers with.
type reviewFakes struct {
	planFakes
	// noSchedule makes a trick's review read as never graded.
	noSchedule bool
}

func (f *reviewFakes) review() service.Review {
	if f.noSchedule {
		return service.Review{}
	}
	return service.Review{
		Schedule:    &dbgen.TrickReview{DueAt: pgtype.Timestamptz{Time: time.Now(), Valid: true}, Lapses: 1, OptedOut: true},
		Events:      []dbgen.TrickReviewEvent{{ID: mustID(testLog), Grade: dbgen.ReviewGradeGood, Source: dbgen.ReviewSourceManual}},
		TotalEvents: 7,
	}
}

func (f *reviewFakes) Get(_ context.Context, _, trickID pgtype.UUID, history int32) (service.Review, error) {
	f.record("Get", trickID, history)
	return f.review(), f.err
}

func (f *reviewFakes) DueConstrained(_ context.Context, _ pgtype.UUID, _ time.Time, limit int32, c *service.TrickConstraints) ([]dbgen.DueTricksForReviewRow, error) {
	f.record("DueConstrained", limit, c != nil)
	return []dbgen.DueTricksForReviewRow{{Trick: dbgen.Trick{ID: mustID(testTrick)}, Lapses: 2}}, f.err
}

func (f *reviewFakes) DueCount(_ context.Context, _ pgtype.UUID, _ time.Time) (int64, error) {
	f.record("DueCount")
	return 3, f.err
}

func (f *reviewFakes) Grade(_ context.Context, _, trickID, eventID pgtype.UUID, grade dbgen.ReviewGrade) (service.Review, error) {
	f.record("Grade", trickID, eventID, grade)
	return f.review(), f.err
}

func (f *reviewFakes) SetOptedOut(_ context.Context, _, trickID pgtype.UUID, optedOut bool) (service.Review, error) {
	f.record("SetOptedOut", trickID, optedOut)
	return f.review(), f.err
}

func (f *reviewFakes) FillReviewSlots(_ context.Context, _, sessionID pgtype.UUID) ([]dbgen.PlanItem, error) {
	f.record("FillReviewSlots", sessionID)
	return []dbgen.PlanItem{{ID: mustID(testLog)}}, f.err
}

func (f *reviewFakes) Constraints(_ context.Context, _, id pgtype.UUID) (*service.TrickConstraints, error) {
	f.record("Constraints", id)
	return &service.TrickConstraints{}, f.err
}

func (f *reviewFakes) Views(_ context.Context, list []dbgen.Trick) ([]service.TrickView, error) {
	return mapAll(list, func(t dbgen.Trick) service.TrickView { return service.TrickView{Trick: t} }), nil
}

func newReviewAPI(t *testing.T, f *reviewFakes) humatest.TestAPI {
	return newTestAPI(t, func(api huma.API) { registerReviewRoutes(api, f, f, f, f, fakeAuth{}) })
}

// TestReviewRoutes covers how each review route reads its request: the
// service calls it makes, the requests it turns away before calling
// anything, and how a service's error becomes a status.
func TestReviewRoutes(t *testing.T) {
	const trick = "/tricks/" + testTrick + "/review"
	for _, tc := range []struct {
		routeCase
		err error
	}{
		{routeCase: routeCase{name: "the due tricks", method: http.MethodGet, path: "/practice-reviews/due", status: http.StatusOK,
			calls: []string{"DueConstrained 10 false"}}},
		{routeCase: routeCase{name: "the due tricks of a session", method: http.MethodGet, path: "/practice-reviews/due?limit=3&sessionId=" + testLog, status: http.StatusOK,
			calls: []string{"Constraints " + testLog, "DueConstrained 3 true"}}},
		{routeCase: routeCase{name: "the due tricks of a session that is not there", method: http.MethodGet, path: "/practice-reviews/due?sessionId=" + testLog,
			status: http.StatusNotFound, calls: []string{"Constraints " + testLog}}, err: service.ErrNotFound},
		{routeCase: routeCase{name: "too many due tricks", method: http.MethodGet, path: "/practice-reviews/due?limit=201",
			status: http.StatusUnprocessableEntity, problem: "query.limit"}},
		{routeCase: routeCase{name: "the due tricks fail", method: http.MethodGet, path: "/practice-reviews/due", status: http.StatusInternalServerError,
			calls: []string{"DueConstrained 10 false"}}, err: errBoom},
		{routeCase: routeCase{name: "due signed out", method: http.MethodGet, path: "/practice-reviews/due", noAuth: true, status: http.StatusUnauthorized}},

		{routeCase: routeCase{name: "a trick's review", method: http.MethodGet, path: trick, status: http.StatusOK, calls: []string{"Get " + testTrick + " 20"}}},
		{routeCase: routeCase{name: "a trick's review with more history", method: http.MethodGet, path: trick + "?history=50", status: http.StatusOK,
			calls: []string{"Get " + testTrick + " 50"}}},
		{routeCase: routeCase{name: "too much history", method: http.MethodGet, path: trick + "?history=201", status: http.StatusUnprocessableEntity, problem: "query.history"}},
		{routeCase: routeCase{name: "a review of a trick that is not there", method: http.MethodGet, path: trick, status: http.StatusNotFound,
			calls: []string{"Get " + testTrick + " 20"}}, err: service.ErrNotFound},

		{routeCase: routeCase{name: "grading", method: http.MethodPost, path: trick + "/grade", body: map[string]any{"id": testLog, "grade": "hard"},
			status: http.StatusOK, calls: []string{"Grade " + testTrick + " " + testLog + " hard"}}},
		{routeCase: routeCase{name: "a grade that is not one", method: http.MethodPost, path: trick + "/grade", body: map[string]any{"id": testLog, "grade": "meh"},
			status: http.StatusUnprocessableEntity, problem: "body.grade"}},
		{routeCase: routeCase{name: "grading under a v4 id", method: http.MethodPost, path: trick + "/grade", body: map[string]any{"id": testV4, "grade": "good"},
			status: http.StatusUnprocessableEntity, problem: "body.id"}},
		{routeCase: routeCase{name: "a grade the service refuses", method: http.MethodPost, path: trick + "/grade", body: map[string]any{"id": testLog, "grade": "good"},
			status: http.StatusUnprocessableEntity, calls: []string{"Grade " + testTrick + " " + testLog + " good"}}, err: service.ErrInvalidGrade},
		{routeCase: routeCase{name: "opting out", method: http.MethodPut, path: trick + "/opt-out", body: map[string]any{"optedOut": true},
			status: http.StatusOK, calls: []string{"SetOptedOut " + testTrick + " true"}}},
		{routeCase: routeCase{name: "opting back in", method: http.MethodPut, path: trick + "/opt-out", body: map[string]any{"optedOut": false},
			status: http.StatusOK, calls: []string{"SetOptedOut " + testTrick + " false"}}},

		{routeCase: routeCase{name: "filling the review slots", method: http.MethodPost, path: "/practice-sessions/" + testList + "/plan/fill-review-slots",
			status: http.StatusOK, calls: []string{"FillReviewSlots " + testList}}},
		{routeCase: routeCase{name: "filling the slots of a session that is not there", method: http.MethodPost, path: "/practice-sessions/" + testList + "/plan/fill-review-slots",
			status: http.StatusNotFound, calls: []string{"FillReviewSlots " + testList}}, err: service.ErrNotFound},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &reviewFakes{}
			f.err = tc.err
			tc.run(t, newReviewAPI(t, f))
			assert.Equal(t, tc.calls, f.calls)
		})
	}
}

// TestReviewBody checks a review is answered with its schedule and its
// history, and a trick never graded with no schedule.
func TestReviewBody(t *testing.T) {
	path := "/tricks/" + testTrick + "/review"
	graded := decodeBody[map[string]any](t, requireOK(t, newReviewAPI(t, &reviewFakes{}).Get(path, testSession)))
	assert.Equal(t, testTrick, graded[trickIDKey])
	assert.EqualValues(t, 7, graded["totalGradings"])
	assert.Equal(t, true, graded["schedule"].(map[string]any)["optedOut"])
	history := graded["history"].([]any)
	require.Len(t, history, 1)
	assert.Equal(t, "manual", history[0].(map[string]any)["source"])

	fresh := decodeBody[map[string]any](t, requireOK(t, newReviewAPI(t, &reviewFakes{noSchedule: true}).Get(path, testSession)))
	assert.Nil(t, fresh["schedule"])
}

// TestDueTrickBody checks a due trick comes with its trick and lapses.
func TestDueTrickBody(t *testing.T) {
	due := decodeBody[[]map[string]any](t, requireOK(t, newReviewAPI(t, &reviewFakes{}).Get("/practice-reviews/due", testSession)))
	require.Len(t, due, 1)
	assert.EqualValues(t, 2, due[0]["lapses"])
	assert.Equal(t, testTrick, due[0]["trick"].(map[string]any)["id"])
}
