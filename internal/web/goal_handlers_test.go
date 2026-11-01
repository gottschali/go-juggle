package web

import (
	"context"
	"errors"
	"maps"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
)

// goalFakes stands in for every service the goal routes call. Each call is
// recorded; err is what the goal service answers with, and the others'
// errors are for the cases that fail further along.
type goalFakes struct {
	callLog
	err, listErr, batchErr, viewsErr error
	achieved                         []service.GoalAchievement
}

func (f *goalFakes) Create(_ context.Context, _ pgtype.UUID, p service.CreateGoalParams) (dbgen.Goal, error) {
	f.record("Create", p.ID, p.TrickID)
	return dbgen.Goal{ID: p.ID, TrickID: p.TrickID}, f.err
}

func (f *goalFakes) WithProgress(_ context.Context, _ pgtype.UUID, goals []dbgen.Goal) ([]service.GoalView, error) {
	return mapAll(goals, func(g dbgen.Goal) service.GoalView {
		return service.GoalView{Goal: g, Progress: 0.5}
	}), nil
}

func (f *goalFakes) ListByUser(context.Context, pgtype.UUID) ([]dbgen.Goal, error) {
	f.record("ListByUser")
	return []dbgen.Goal{{ID: mustID(testGoal), TrickID: mustID(testTrick)}}, f.err
}

func (f *goalFakes) ListByTrick(_ context.Context, _, trickID pgtype.UUID) ([]dbgen.Goal, error) {
	f.record("ListByTrick", trickID)
	return nil, f.err
}

func (f *goalFakes) Achievements(context.Context, pgtype.UUID) ([]service.GoalAchievement, error) {
	return f.achieved, nil
}

func (f *goalFakes) Update(_ context.Context, _, id pgtype.UUID, p service.UpdateGoalParams) (dbgen.Goal, error) {
	f.record("Update", id, p.Stat, p.Target)
	return dbgen.Goal{ID: id}, f.err
}

func (f *goalFakes) MarkAchieved(_ context.Context, _, id pgtype.UUID, at time.Time) (dbgen.Goal, error) {
	f.record("MarkAchieved", id, at.UTC().Format(time.RFC3339))
	return dbgen.Goal{ID: id}, f.err
}

func (f *goalFakes) UnmarkAchieved(_ context.Context, _, id pgtype.UUID) (dbgen.Goal, error) {
	f.record("UnmarkAchieved", id)
	return dbgen.Goal{ID: id}, f.err
}

func (f *goalFakes) Delete(_ context.Context, _, id pgtype.UUID) error {
	f.record("Delete", id)
	return f.err
}

func (f *goalFakes) AddGoal(_ context.Context, _, listID, goalID pgtype.UUID) error {
	f.record("AddGoal", listID, goalID)
	return f.listErr
}

func (f *goalFakes) Set(_ context.Context, _ pgtype.UUID, p service.GoalBatchParams) ([]dbgen.Goal, error) {
	f.record("Set", len(p.Items), p.Metric, p.Stat)
	return mapAll(p.Items, func(i service.GoalBatchItem) dbgen.Goal { return dbgen.Goal{ID: i.ID, TrickID: i.TrickID} }), f.batchErr
}

func (f *goalFakes) ViewsByID(_ context.Context, ids []pgtype.UUID) (map[pgtype.UUID]service.TrickView, error) {
	views := map[pgtype.UUID]service.TrickView{}
	for _, id := range ids {
		views[id] = service.TrickView{Siteswap: "531"}
	}
	return views, f.viewsErr
}

func newGoalAPI(t *testing.T, f *goalFakes) humatest.TestAPI {
	return newTestAPI(t, func(api huma.API) { registerGoalRoutes(api, f, f, f, f, fakeAuth{}) })
}

// TestGoalRoutes covers how each goal route reads its request: the service
// calls it makes, the requests it turns away before calling anything, and
// how a service's error becomes a status.
func TestGoalRoutes(t *testing.T) {
	var (
		stat   = map[string]any{"id": testGoal, trickIDKey: testTrick, "metric": "catches", "stat": "best", "target": 20}
		custom = map[string]any{"id": testGoal, trickIDKey: testTrick, "description": "clean 3 in a row"}
		with   = func(base map[string]any, k string, v any) map[string]any {
			out := maps.Clone(base)
			out[k] = v
			return out
		}
		create = "Create " + testGoal + " " + testTrick
		batch  = map[string]any{"metric": "catches", "stat": "best", "items": []any{
			map[string]any{"id": testGoal, trickIDKey: testTrick, "target": 10},
		}}
	)
	for _, tc := range []struct {
		routeCase
		err, listErr, batchErr error
	}{
		{routeCase: routeCase{name: "a stat goal", method: http.MethodPost, path: "/goals", body: stat,
			status: http.StatusCreated, calls: []string{create}}},
		{routeCase: routeCase{name: "a custom goal", method: http.MethodPost, path: "/goals", body: custom,
			status: http.StatusCreated, calls: []string{create}}},
		{routeCase: routeCase{name: "a goal on a list", method: http.MethodPost, path: "/goals", body: with(stat, "listId", testList),
			status: http.StatusCreated, calls: []string{create, "AddGoal " + testList + " " + testGoal}}},
		{routeCase: routeCase{name: "a goal on a list that is not the user's", method: http.MethodPost, path: "/goals", body: with(stat, "listId", testList),
			status: http.StatusNotFound, calls: []string{create, "AddGoal " + testList + " " + testGoal}}, listErr: service.ErrNotFound},
		{routeCase: routeCase{name: "a goal the service refuses", method: http.MethodPost, path: "/goals", body: stat,
			status: http.StatusUnprocessableEntity, calls: []string{create}}, err: service.ErrInvalidGoal},
		{routeCase: routeCase{name: "a target without a metric", method: http.MethodPost, path: "/goals",
			body:   map[string]any{"id": testGoal, trickIDKey: testTrick, "target": 20},
			status: http.StatusUnprocessableEntity, problem: wholeBody}},
		{routeCase: routeCase{name: "a metric without a stat or target", method: http.MethodPost, path: "/goals",
			body:   map[string]any{"id": testGoal, trickIDKey: testTrick, "metric": "catches"},
			status: http.StatusUnprocessableEntity, problem: wholeBody}},
		{routeCase: routeCase{name: "a goal with a v4 id", method: http.MethodPost, path: "/goals", body: with(stat, "id", testV4),
			status: http.StatusUnprocessableEntity, problem: "body.id"}},
		{routeCase: routeCase{name: "a hand that is not one", method: http.MethodPost, path: "/goals", body: with(stat, "side", "middle"),
			status: http.StatusUnprocessableEntity, problem: "body.side"}},
		{routeCase: routeCase{name: "a description too long", method: http.MethodPost, path: "/goals", body: with(custom, "description", strings.Repeat("x", 201)),
			status: http.StatusUnprocessableEntity, problem: "body.description"}},
		{routeCase: routeCase{name: "creating signed out", method: http.MethodPost, path: "/goals", body: stat, noAuth: true,
			status: http.StatusUnauthorized}},

		{routeCase: routeCase{name: "goals in a batch", method: http.MethodPost, path: "/goals/batch", body: batch,
			status: http.StatusOK, calls: []string{"Set 1 catches best"}}},
		{routeCase: routeCase{name: "an empty batch", method: http.MethodPost, path: "/goals/batch", body: with(batch, "items", []any{}),
			status: http.StatusUnprocessableEntity, problem: "body.items"}},
		{routeCase: routeCase{name: "a batch the service refuses", method: http.MethodPost, path: "/goals/batch", body: batch,
			status: http.StatusUnprocessableEntity, calls: []string{"Set 1 catches best"}}, batchErr: service.ErrInvalidBatch},

		{routeCase: routeCase{name: "every goal", method: http.MethodGet, path: "/goals",
			status: http.StatusOK, calls: []string{"ListByUser"}}},
		{routeCase: routeCase{name: "a trick's goals", method: http.MethodGet, path: "/goals?trickId=" + testTrick,
			status: http.StatusOK, calls: []string{"ListByTrick " + testTrick}}},
		{routeCase: routeCase{name: "a trick id that is not a uuid", method: http.MethodGet, path: "/goals?trickId=up-next",
			status: http.StatusUnprocessableEntity, problem: "query.trickId"}},
		{routeCase: routeCase{name: "listing signed out", method: http.MethodGet, path: "/goals", noAuth: true,
			status: http.StatusUnauthorized}},

		{routeCase: routeCase{name: "a new target", method: http.MethodPatch, path: "/goals/" + testGoal,
			body: map[string]any{"stat": "mean", "target": 12}, status: http.StatusOK, calls: []string{"Update " + testGoal + " mean 12"}}},
		{routeCase: routeCase{name: "a sixth milestone", method: http.MethodPatch, path: "/goals/" + testGoal,
			body: map[string]any{"milestone": true}, status: http.StatusConflict, calls: []string{"Update " + testGoal + "  0"}},
			err: service.ErrTooManyMilestones},
		{routeCase: routeCase{name: "a stat that is not one", method: http.MethodPatch, path: "/goals/" + testGoal,
			body: map[string]any{"stat": "median"}, status: http.StatusUnprocessableEntity, problem: "body.stat"}},
		{routeCase: routeCase{name: "a goal that is not there", method: http.MethodPatch, path: "/goals/" + testGoal,
			body: map[string]any{"target": 3}, status: http.StatusNotFound, calls: []string{"Update " + testGoal + "  3"}},
			err: service.ErrNotFound},

		{routeCase: routeCase{name: "ticking a goal off at a time", method: http.MethodPost, path: "/goals/" + testGoal + "/achieve",
			body: map[string]any{"achievedAt": "2026-10-01T12:00:00Z"}, status: http.StatusOK,
			calls: []string{"MarkAchieved " + testGoal + " 2026-10-01T12:00:00Z"}}},
		{routeCase: routeCase{name: "someone else's goal", method: http.MethodPost, path: "/goals/" + testGoal + "/achieve",
			body: map[string]any{"achievedAt": "2026-10-01T12:00:00Z"}, status: http.StatusForbidden,
			calls: []string{"MarkAchieved " + testGoal + " 2026-10-01T12:00:00Z"}}, err: service.ErrForbidden},
		{routeCase: routeCase{name: "taking a tick back", method: http.MethodDelete, path: "/goals/" + testGoal + "/achieve",
			status: http.StatusOK, calls: []string{"UnmarkAchieved " + testGoal}}},
		{routeCase: routeCase{name: "deleting a goal", method: http.MethodDelete, path: "/goals/" + testGoal,
			status: http.StatusNoContent, calls: []string{"Delete " + testGoal}}},
		{routeCase: routeCase{name: "a goal id that is not a uuid", method: http.MethodDelete, path: "/goals/up-next",
			status: http.StatusUnprocessableEntity, problem: "path.id"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &goalFakes{err: tc.err, listErr: tc.listErr, batchErr: tc.batchErr}
			tc.run(t, newGoalAPI(t, f))
			assert.Equal(t, tc.calls, f.calls)
		})
	}
}

// TestTickingAGoalOffDefaultsToNow checks a tick with no time is made now.
func TestTickingAGoalOffDefaultsToNow(t *testing.T) {
	f := &goalFakes{}
	before := time.Now()
	resp := newGoalAPI(t, f).Post("/goals/"+testGoal+"/achieve", testSession)
	require.Equal(t, http.StatusOK, resp.Code, "body: %s", resp.Body.String())
	require.Len(t, f.calls, 1)
	at, err := time.Parse(time.RFC3339, strings.Fields(f.calls[0])[2])
	require.NoError(t, err)
	assert.WithinDuration(t, before, at, time.Minute)
}

// TestGoalBodies checks what a goal is answered with: its progress and
// trick, and in the listing when it was achieved.
func TestGoalBodies(t *testing.T) {
	achievedOn := time.Date(2026, 9, 1, 12, 0, 0, 0, time.UTC)
	f := &goalFakes{achieved: []service.GoalAchievement{{
		Goal: service.GoalView{Goal: dbgen.Goal{ID: mustID(testGoal)}}, At: achievedOn,
	}}}
	resp := newGoalAPI(t, f).Get("/goals", testSession)
	require.Equal(t, http.StatusOK, resp.Code, "body: %s", resp.Body.String())
	goals := decodeBody[[]map[string]any](t, resp)
	require.Len(t, goals, 1)
	assert.Equal(t, testGoal, goals[0]["id"])
	assert.InDelta(t, 0.5, goals[0]["progress"], 1e-9)
	assert.Equal(t, map[string]any{"name": nil, "siteswap": "531"}, goals[0]["trick"])
	assert.Equal(t, "2026-09-01T12:00:00Z", goals[0]["achievedOn"])
}

// TestGoalTrickNamesFailing checks a failing trick lookup is a 500, and
// not a goal without its trick.
func TestGoalTrickNamesFailing(t *testing.T) {
	f := &goalFakes{viewsErr: errors.New("db down")}
	resp := newGoalAPI(t, f).Get("/goals", testSession)
	assert.Equal(t, http.StatusInternalServerError, resp.Code)
}
