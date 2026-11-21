package web

import (
	"context"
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

// fakeLists stands in for the list service, and the trick service's one
// call a list's goals need. Each call is recorded; err is what the call a
// route makes first answers with, and getErr what reading the list back
// afterwards does.
type fakeLists struct {
	callLog
	err, getErr error
}

func (f *fakeLists) view(id pgtype.UUID) service.ListView {
	return service.ListView{
		TrickList:      dbgen.TrickList{ID: id, UserID: testUser, Name: "Flashy"},
		ItemCount:      2,
		Goals:          []service.GoalView{{Goal: dbgen.Goal{ID: mustID(testGoal), TrickID: mustID(testTrick)}}},
		ForkedFromName: "Basics",
	}
}

func (f *fakeLists) Library(context.Context, pgtype.UUID) ([]service.ListView, error) {
	f.record("Library")
	return []service.ListView{f.view(mustID(testList))}, f.err
}

func (f *fakeLists) Discover(_ context.Context, _ pgtype.UUID, p service.DiscoverParams) ([]service.ListView, int64, error) {
	f.record("Discover", p.Search, p.Sort, p.Limit, p.Offset)
	return []service.ListView{f.view(mustID(testList))}, 31, f.err
}

func (f *fakeLists) GetReadable(_ context.Context, _, id pgtype.UUID) (service.ListView, error) {
	f.record("GetReadable", id)
	return f.view(id), f.getErr
}

func (f *fakeLists) Follow(_ context.Context, _, id pgtype.UUID) error {
	f.record("Follow", id)
	return f.err
}

func (f *fakeLists) Unfollow(_ context.Context, _, id pgtype.UUID) error {
	f.record("Unfollow", id)
	return f.err
}

func (f *fakeLists) Fork(_ context.Context, _, id, newID pgtype.UUID) (dbgen.TrickList, error) {
	f.record("Fork", id, newID)
	return dbgen.TrickList{ID: newID}, f.err
}

func (f *fakeLists) Create(_ context.Context, _, id pgtype.UUID, fields service.ListFields) (dbgen.TrickList, error) {
	f.record("Create", id, fields.Name, fields.Visibility, text(fields.Icon))
	return dbgen.TrickList{ID: id}, f.err
}

func (f *fakeLists) Update(_ context.Context, _, id pgtype.UUID, p service.ListPatch) (dbgen.TrickList, error) {
	visibility := "-"
	if p.Visibility != nil {
		visibility = string(*p.Visibility)
	}
	f.record("Update", id, text(p.Name), visibility)
	return dbgen.TrickList{ID: id}, f.err
}

func (f *fakeLists) Delete(_ context.Context, _, id pgtype.UUID) error {
	f.record("Delete", id)
	return f.err
}

func (f *fakeLists) Entries(_ context.Context, _, id pgtype.UUID) ([]service.ListEntry, error) {
	f.record("Entries", id)
	return []service.ListEntry{{
		Position: "a0", Trick: service.TrickView{Trick: dbgen.Trick{ID: mustID(testTrick)}},
		Goals: []service.GoalView{{Goal: dbgen.Goal{ID: mustID(testGoal), TrickID: mustID(testTrick)}}},
	}}, f.err
}

func (f *fakeLists) AddTrick(_ context.Context, _, listID, trickID pgtype.UUID) error {
	f.record("AddTrick", listID, trickID)
	return f.err
}

func (f *fakeLists) AddSiteswaps(_ context.Context, _, listID pgtype.UUID, notations []string) (int, []service.ReusedTrick, error) {
	f.record("AddSiteswaps", listID, len(notations))
	return 1, []service.ReusedTrick{{Siteswap: "531", Trick: dbgen.Trick{ID: mustID(testTrick)}}}, f.err
}

func (f *fakeLists) CreateWithSiteswaps(
	_ context.Context, _, id pgtype.UUID, fields service.ListFields, notations []string,
) (int, []service.ReusedTrick, error) {
	f.record("CreateWithSiteswaps", id, fields.Name, fields.Visibility, text(fields.Icon), len(notations))
	return 2, nil, f.err
}

func (f *fakeLists) RemoveTrick(_ context.Context, _, listID, trickID pgtype.UUID) error {
	f.record("RemoveTrick", listID, trickID)
	return f.err
}

func (f *fakeLists) Move(_ context.Context, _, listID, trickID pgtype.UUID, after, before *string) (string, error) {
	f.record("Move", listID, trickID, text(after), text(before))
	return "a5", f.err
}

func (f *fakeLists) AddGoal(_ context.Context, _, listID, goalID pgtype.UUID) error {
	f.record("AddGoal", listID, goalID)
	return f.err
}

func (f *fakeLists) RemoveGoal(_ context.Context, _, listID, goalID pgtype.UUID) error {
	f.record("RemoveGoal", listID, goalID)
	return f.err
}

func (f *fakeLists) ViewsByID(context.Context, []pgtype.UUID) (map[pgtype.UUID]service.TrickView, error) {
	return map[pgtype.UUID]service.TrickView{}, nil
}

func newListAPI(t *testing.T, f *fakeLists) humatest.TestAPI {
	return newTestAPI(t, func(api huma.API) { registerListRoutes(api, f, f, fakeAuth{}) })
}

// TestListRoutes covers how each list route reads its request: the service
// calls it makes, the requests it turns away before calling anything, and
// how a service's error becomes a status.
func TestListRoutes(t *testing.T) {
	const (
		list  = "/lists/" + testList
		fresh = "01935f3b-7c4a-7def-8123-0123456789b2"
		read  = "GetReadable " + testList
	)
	var (
		get, put, post, patch, del = http.MethodGet, http.MethodPut, http.MethodPost, http.MethodPatch, http.MethodDelete
		create                     = map[string]any{"id": fresh, "name": "Flashy", "visibility": "private"}
	)
	for _, tc := range []struct {
		routeCase
		err, getErr error
	}{
		{routeCase: routeCase{name: "the library", method: get, path: "/lists", status: http.StatusOK, calls: []string{"Library"}}},
		{routeCase: routeCase{name: "the library signed out", method: get, path: "/lists", noAuth: true, status: http.StatusOK, calls: []string{"Library"}}},
		{routeCase: routeCase{name: "discovering", method: get, path: "/lists/discover", status: http.StatusOK,
			calls: []string{"Discover  popular 12 0"}}},
		{routeCase: routeCase{name: "discovering by name, newest first", method: get, path: "/lists/discover?q=flash&sort=recent&limit=5&offset=10",
			status: http.StatusOK, calls: []string{"Discover flash recent 5 10"}}},
		{routeCase: routeCase{name: "discovering in an order that is not one", method: get, path: "/lists/discover?sort=best",
			status: http.StatusUnprocessableEntity, problem: "query.sort"}},
		{routeCase: routeCase{name: "discovering too many", method: get, path: "/lists/discover?limit=101",
			status: http.StatusUnprocessableEntity, problem: "query.limit"}},

		{routeCase: routeCase{name: "following", method: put, path: list + "/follow", status: http.StatusOK, calls: []string{"Follow " + testList, read}}},
		{routeCase: routeCase{name: "following a private list", method: put, path: list + "/follow", status: http.StatusUnprocessableEntity,
			calls: []string{"Follow " + testList}}, err: service.ErrListNotPublic},
		{routeCase: routeCase{name: "following signed out", method: put, path: list + "/follow", noAuth: true, status: http.StatusUnauthorized}},
		{routeCase: routeCase{name: "following, then the list is gone", method: put, path: list + "/follow", status: http.StatusNotFound,
			calls: []string{"Follow " + testList, read}}, getErr: service.ErrNotFound},
		{routeCase: routeCase{name: "unfollowing", method: del, path: list + "/follow", status: http.StatusNoContent, calls: []string{"Unfollow " + testList}}},
		{routeCase: routeCase{name: "forking", method: post, path: list + "/fork", body: map[string]any{"id": fresh}, status: http.StatusCreated,
			calls: []string{"Fork " + testList + " " + fresh, "GetReadable " + fresh}}},
		{routeCase: routeCase{name: "forking under a v4 id", method: post, path: list + "/fork", body: map[string]any{"id": testV4},
			status: http.StatusUnprocessableEntity, problem: "body.id"}},
		{routeCase: routeCase{name: "forking your own list", method: post, path: list + "/fork", body: map[string]any{"id": fresh}, status: http.StatusUnprocessableEntity,
			calls: []string{"Fork " + testList + " " + fresh}}, err: service.ErrOwnList},

		{routeCase: routeCase{name: "creating", method: post, path: "/lists", body: create, status: http.StatusCreated,
			calls: []string{"Create " + fresh + " Flashy private -", "GetReadable " + fresh}}},
		{routeCase: routeCase{name: "creating a public list with an icon", method: post, path: "/lists",
			body:   map[string]any{"id": fresh, "name": "Flashy", "visibility": "public", "icon": "star"},
			status: http.StatusCreated, calls: []string{"Create " + fresh + " Flashy public star", "GetReadable " + fresh}}},
		{routeCase: routeCase{name: "creating with a bad icon", method: post, path: "/lists", body: create, status: http.StatusUnprocessableEntity,
			calls: []string{"Create " + fresh + " Flashy private -"}}, err: service.ErrInvalidIcon},
		{routeCase: routeCase{name: "creating with no name", method: post, path: "/lists", body: map[string]any{"id": fresh, "name": "", "visibility": "private"},
			status: http.StatusUnprocessableEntity, problem: "body.name"}},
		{routeCase: routeCase{name: "creating with a visibility that is not one", method: post, path: "/lists",
			body: map[string]any{"id": fresh, "name": "x", "visibility": "secret"}, status: http.StatusUnprocessableEntity, problem: "body.visibility"}},
		{routeCase: routeCase{name: "creating under a v4 id", method: post, path: "/lists", body: map[string]any{"id": testV4, "name": "x", "visibility": "private"},
			status: http.StatusUnprocessableEntity, problem: "body.id"}},

		{routeCase: routeCase{name: "a list", method: get, path: list, status: http.StatusOK, calls: []string{read}}},
		{routeCase: routeCase{name: "a list signed out", method: get, path: list, noAuth: true, status: http.StatusOK, calls: []string{read}}},
		{routeCase: routeCase{name: "a list that is not readable", method: get, path: list, status: http.StatusNotFound, calls: []string{read}}, getErr: service.ErrNotFound},
		{routeCase: routeCase{name: "changing a list", method: patch, path: list, body: map[string]any{"name": "Basics", "visibility": "shared"},
			status: http.StatusOK, calls: []string{"Update " + testList + " Basics shared", read}}},
		{routeCase: routeCase{name: "changing nothing", method: patch, path: list, body: map[string]any{},
			status: http.StatusOK, calls: []string{"Update " + testList + " - -", read}}},
		{routeCase: routeCase{name: "changing someone else's list", method: patch, path: list, body: map[string]any{"name": "Basics"},
			status: http.StatusForbidden, calls: []string{"Update " + testList + " Basics -"}}, err: service.ErrForbidden},
		{routeCase: routeCase{name: "renaming to nothing", method: patch, path: list, body: map[string]any{"name": ""},
			status: http.StatusUnprocessableEntity, problem: "body.name"}},
		{routeCase: routeCase{name: "deleting", method: del, path: list, status: http.StatusNoContent, calls: []string{"Delete " + testList}}},
		{routeCase: routeCase{name: "a list id that is not a uuid", method: get, path: "/lists/mine", status: http.StatusUnprocessableEntity, problem: "path.id"}},

		{routeCase: routeCase{name: "the items", method: get, path: list + "/items", status: http.StatusOK, calls: []string{"Entries " + testList}}},
		{routeCase: routeCase{name: "the items of a list that is not there", method: get, path: list + "/items", status: http.StatusNotFound,
			calls: []string{"Entries " + testList}}, err: service.ErrNotFound},
		{routeCase: routeCase{name: "adding an item", method: put, path: list + "/items/" + testTrick, status: http.StatusNoContent,
			calls: []string{"AddTrick " + testList + " " + testTrick}}},
		{routeCase: routeCase{name: "adding siteswaps", method: post, path: list + "/siteswaps", body: map[string]any{"notations": []string{"531", "441"}},
			status: http.StatusOK, calls: []string{"AddSiteswaps " + testList + " 2"}}},
		{routeCase: routeCase{name: "adding no siteswaps", method: post, path: list + "/siteswaps", body: map[string]any{"notations": []string{}},
			status: http.StatusUnprocessableEntity, problem: "body.notations"}},
		{routeCase: routeCase{name: "adding a siteswap that is not one", method: post, path: list + "/siteswaps", body: map[string]any{"notations": []string{"54"}},
			status: http.StatusUnprocessableEntity, calls: []string{"AddSiteswaps " + testList + " 1"}}, err: service.ErrInvalidSiteswap},
		{routeCase: routeCase{name: "adding siteswaps to a new list", method: post, path: "/lists/" + fresh + "/siteswaps",
			body:   map[string]any{"notations": []string{"531", "441"}, "newList": map[string]any{"name": "Flashy", "visibility": "private", "icon": "star"}},
			status: http.StatusOK, calls: []string{"CreateWithSiteswaps " + fresh + " Flashy private star 2"}}},
		{routeCase: routeCase{name: "adding a siteswap that is not one to a new list", method: post, path: "/lists/" + fresh + "/siteswaps",
			body:   map[string]any{"notations": []string{"54"}, "newList": map[string]any{"name": "Flashy", "visibility": "private"}},
			status: http.StatusUnprocessableEntity, calls: []string{"CreateWithSiteswaps " + fresh + " Flashy private - 1"}}, err: service.ErrInvalidSiteswap},
		{routeCase: routeCase{name: "adding siteswaps to a new list under an id not minted for it", method: post, path: "/lists/01935f3b-7c4a-4def-8123-0123456789b2/siteswaps",
			body:   map[string]any{"notations": []string{"531"}, "newList": map[string]any{"name": "Flashy", "visibility": "private"}},
			status: http.StatusUnprocessableEntity, problem: "path.id"}},
		{routeCase: routeCase{name: "adding siteswaps to a new list with no name", method: post, path: "/lists/" + fresh + "/siteswaps",
			body:   map[string]any{"notations": []string{"531"}, "newList": map[string]any{"name": "", "visibility": "private"}},
			status: http.StatusUnprocessableEntity, problem: "body.newList.name"}},
		{routeCase: routeCase{name: "removing an item", method: del, path: list + "/items/" + testTrick, status: http.StatusNoContent,
			calls: []string{"RemoveTrick " + testList + " " + testTrick}}},
		{routeCase: routeCase{name: "moving an item", method: post, path: list + "/items/" + testTrick + "/move", body: map[string]any{"after": "a0", "before": "a1"},
			status: http.StatusOK, calls: []string{"Move " + testList + " " + testTrick + " a0 a1"}}},
		{routeCase: routeCase{name: "moving an item to the start", method: post, path: list + "/items/" + testTrick + "/move", body: map[string]any{"before": "a1"},
			status: http.StatusOK, calls: []string{"Move " + testList + " " + testTrick + " - a1"}}},
		{routeCase: routeCase{name: "moving next to items that changed", method: post, path: list + "/items/" + testTrick + "/move", body: map[string]any{},
			status: http.StatusConflict, calls: []string{"Move " + testList + " " + testTrick + " - -"}}, err: service.ErrStaleNeighbours},

		{routeCase: routeCase{name: "putting a goal on a list", method: put, path: list + "/goals/" + testGoal, status: http.StatusOK,
			calls: []string{"AddGoal " + testList + " " + testGoal, read}}},
		{routeCase: routeCase{name: "taking a goal off a list", method: del, path: list + "/goals/" + testGoal, status: http.StatusOK,
			calls: []string{"RemoveGoal " + testList + " " + testGoal, read}}},
		{routeCase: routeCase{name: "a goal id that is not a uuid", method: put, path: list + "/goals/next", status: http.StatusUnprocessableEntity, problem: "path.goalId"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &fakeLists{err: tc.err, getErr: tc.getErr}
			tc.run(t, newListAPI(t, f))
			assert.Equal(t, tc.calls, f.calls)
		})
	}
}

// TestListBody checks what a list is answered with: the owner's flag, its
// completion, where it was forked from, and its goals.
func TestListBody(t *testing.T) {
	resp := newListAPI(t, &fakeLists{}).Get("/lists/"+testList, testSession)
	require.Equal(t, http.StatusOK, resp.Code, "body: %s", resp.Body.String())
	body := decodeBody[map[string]any](t, resp)
	assert.Equal(t, "Flashy", body["name"])
	assert.Equal(t, true, body["owned"])
	assert.EqualValues(t, 2, body["itemCount"])
	assert.Len(t, body["goals"], 1)
	// The test list has no source, so there is nothing to show of a fork.
	assert.NotContains(t, body, "forkedFrom")
}

// TestForkedFromNeedsItsSource checks a fork says where it came from only
// while the viewer can still read the source.
func TestForkedFromNeedsItsSource(t *testing.T) {
	fork := service.ListView{ForkedFromName: "Basics"}
	fork.ForkedFromID = mustID(testList)
	assert.Equal(t, &listRefBody{ID: ID(mustID(testList)), Name: "Basics"}, forkedFrom(fork))
	fork.ForkedFromName = ""
	assert.Nil(t, forkedFrom(fork))
}

// TestDiscoverBody checks the directory's lists come with the total, and
// without the goals of lists that are someone else's.
func TestDiscoverBody(t *testing.T) {
	resp := newListAPI(t, &fakeLists{}).Get("/lists/discover", testSession)
	require.Equal(t, http.StatusOK, resp.Code, "body: %s", resp.Body.String())
	body := decodeBody[map[string]any](t, resp)
	assert.EqualValues(t, 31, body["total"])
	lists := body["lists"].([]any)
	require.Len(t, lists, 1)
	assert.Empty(t, lists[0].(map[string]any)["goals"])
}
