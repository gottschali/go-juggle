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
		ID: id, UserID: testUser, Name: "Flashy",
		ItemCount:      2,
		Goals:          []service.GoalView{{ID: mustID(testGoal), TrickID: mustID(testTrick)}},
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
		ID: mustID(testItem), Kind: dbgen.ListItemKindTrick, Position: "a0",
		Trick: service.TrickView{Trick: dbgen.Trick{ID: mustID(testTrick)}},
		Goals: []service.GoalView{{ID: mustID(testGoal), TrickID: mustID(testTrick)}},
	}, {
		ID: mustID("01935f3b-7c4a-7def-8123-0123456789b0"), Kind: dbgen.ListItemKindNote, Position: "a1", Note: "Warm up",
	}}, f.err
}

func (f *fakeLists) AddItem(_ context.Context, _, listID pgtype.UUID, item service.NewListItem) (service.ListEntry, error) {
	f.record("AddItem", listID, item.ID, item.TrickID.Valid, item.Note)
	entry := service.ListEntry{ID: item.ID, Kind: dbgen.ListItemKindNote, Note: item.Note}
	if item.TrickID.Valid {
		entry.Kind = dbgen.ListItemKindTrick
		entry.Trick.ID = item.TrickID
	}
	return entry, f.err
}

func (f *fakeLists) SetNote(_ context.Context, _, listID, itemID pgtype.UUID, note string) error {
	f.record("SetNote", listID, itemID, note)
	return f.err
}

func (f *fakeLists) RemoveItem(_ context.Context, _, listID, itemID pgtype.UUID) error {
	f.record("RemoveItem", listID, itemID)
	return f.err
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

func (f *fakeLists) AddPatterns(
	_ context.Context, _, listID pgtype.UUID, lines []service.PatternLine, dryRun bool,
) ([]service.PatternResult, error) {
	f.record("AddPatterns", listID, len(lines), dryRun)
	results := make([]service.PatternResult, len(lines))
	for i, l := range lines {
		results[i] = service.PatternResult{Line: l, Outcome: service.PatternCreated}
		if l.Notation == "3" {
			results[i].Outcome = service.PatternReused
			results[i].Trick = dbgen.Trick{
				ID: mustID(testTrick), Name: pgtype.Text{String: "Cascade", Valid: true}, Visibility: dbgen.TrickVisibilityPublic,
			}
		} else if !dryRun {
			results[i].Trick = dbgen.Trick{ID: mustID(testTrick), Name: pgtype.Text{String: l.Name, Valid: l.Name != ""}}
		}
	}
	if len(lines) > 1 {
		results[1] = service.PatternResult{Line: lines[1], Outcome: service.PatternInvalid, Err: service.ErrInvalidSiteswap}
	}
	return results, f.err
}

func (f *fakeLists) RemoveTrick(_ context.Context, _, listID, trickID pgtype.UUID) error {
	f.record("RemoveTrick", listID, trickID)
	return f.err
}

func (f *fakeLists) Move(_ context.Context, _, listID, itemID pgtype.UUID, after, before *string) (string, error) {
	f.record("Move", listID, itemID, text(after), text(before))
	return "a5", f.err
}

func (f *fakeLists) SetOrder(_ context.Context, _, listID pgtype.UUID, expectedIDs, itemIDs []pgtype.UUID) error {
	f.record("SetOrder", listID, len(expectedIDs), len(itemIDs))
	return f.err
}

func (f *fakeLists) Pathway(_ context.Context, _, listID pgtype.UUID) (service.Pathway, error) {
	f.record("Pathway", listID)
	return service.Pathway{
		Edges:       []service.ListEdge{{From: mustID(testItem), To: mustID(testTrick)}},
		Suggestions: []service.ListEdge{},
	}, f.err
}

func (f *fakeLists) AddEdge(_ context.Context, _, listID, from, to pgtype.UUID) error {
	f.record("AddEdge", listID, from, to)
	return f.err
}

func (f *fakeLists) RemoveEdge(_ context.Context, _, listID, from, to pgtype.UUID) error {
	f.record("RemoveEdge", listID, from, to)
	return f.err
}

func (f *fakeLists) SetMode(_ context.Context, _, listID pgtype.UUID, mode dbgen.ListMode) (dbgen.TrickList, error) {
	f.record("SetMode", listID, mode)
	return dbgen.TrickList{ID: listID, Mode: mode}, f.err
}

func (f *fakeLists) Tick(_ context.Context, _, listID, itemID pgtype.UUID, ticked bool) error {
	f.record("Tick", listID, itemID, ticked)
	return f.err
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
		{name: "the library", method: get, path: "/lists", status: http.StatusOK, calls: []string{"Library"}},
		{name: "the library signed out", method: get, path: "/lists", noAuth: true, status: http.StatusOK, calls: []string{"Library"}},
		{name: "discovering", method: get, path: "/lists/discover", status: http.StatusOK,
			calls: []string{"Discover  popular 12 0"}},
		{name: "discovering by name, newest first", method: get, path: "/lists/discover?q=flash&sort=recent&limit=5&offset=10",
			status: http.StatusOK, calls: []string{"Discover flash recent 5 10"}},
		{name: "discovering in an order that is not one", method: get, path: "/lists/discover?sort=best",
			status: http.StatusUnprocessableEntity, problem: "query.sort"},
		{name: "discovering too many", method: get, path: "/lists/discover?limit=101",
			status: http.StatusUnprocessableEntity, problem: "query.limit"},

		{name: "following", method: put, path: list + "/follow", status: http.StatusOK, calls: []string{"Follow " + testList, read}},
		{name: "following a private list", method: put, path: list + "/follow", status: http.StatusUnprocessableEntity,
			calls: []string{"Follow " + testList}, err: service.ErrListNotPublic},
		{name: "following signed out", method: put, path: list + "/follow", noAuth: true, status: http.StatusUnauthorized},
		{name: "following, then the list is gone", method: put, path: list + "/follow", status: http.StatusNotFound,
			calls: []string{"Follow " + testList, read}, getErr: service.ErrNotFound},
		{name: "unfollowing", method: del, path: list + "/follow", status: http.StatusNoContent, calls: []string{"Unfollow " + testList}},
		{name: "forking", method: post, path: list + "/fork", body: map[string]any{"id": fresh}, status: http.StatusCreated,
			calls: []string{"Fork " + testList + " " + fresh, "GetReadable " + fresh}},
		{name: "forking under a v4 id", method: post, path: list + "/fork", body: map[string]any{"id": testV4},
			status: http.StatusUnprocessableEntity, problem: "body.id"},
		{name: "forking your own list", method: post, path: list + "/fork", body: map[string]any{"id": fresh}, status: http.StatusUnprocessableEntity,
			calls: []string{"Fork " + testList + " " + fresh}, err: service.ErrOwnList},

		{name: "creating", method: post, path: "/lists", body: create, status: http.StatusCreated,
			calls: []string{"Create " + fresh + " Flashy private -", "GetReadable " + fresh}},
		{name: "creating a public list with an icon", method: post, path: "/lists",
			body:   map[string]any{"id": fresh, "name": "Flashy", "visibility": "public", "icon": "star"},
			status: http.StatusCreated, calls: []string{"Create " + fresh + " Flashy public star", "GetReadable " + fresh}},
		{name: "creating with a bad icon", method: post, path: "/lists", body: create, status: http.StatusUnprocessableEntity,
			calls: []string{"Create " + fresh + " Flashy private -"}, err: service.ErrInvalidIcon},
		{name: "creating with no name", method: post, path: "/lists", body: map[string]any{"id": fresh, "name": "", "visibility": "private"},
			status: http.StatusUnprocessableEntity, problem: "body.name"},
		{name: "creating with a visibility that is not one", method: post, path: "/lists",
			body: map[string]any{"id": fresh, "name": "x", "visibility": "secret"}, status: http.StatusUnprocessableEntity, problem: "body.visibility"},
		{name: "creating under a v4 id", method: post, path: "/lists", body: map[string]any{"id": testV4, "name": "x", "visibility": "private"},
			status: http.StatusUnprocessableEntity, problem: "body.id"},

		{name: "a list", method: get, path: list, status: http.StatusOK, calls: []string{read}},
		{name: "a list signed out", method: get, path: list, noAuth: true, status: http.StatusOK, calls: []string{read}},
		{name: "a list that is not readable", method: get, path: list, status: http.StatusNotFound, calls: []string{read}, getErr: service.ErrNotFound},
		{name: "changing a list", method: patch, path: list, body: map[string]any{"name": "Basics", "visibility": "shared"},
			status: http.StatusOK, calls: []string{"Update " + testList + " Basics shared", read}},
		{name: "changing nothing", method: patch, path: list, body: map[string]any{},
			status: http.StatusOK, calls: []string{"Update " + testList + " - -", read}},
		{name: "changing someone else's list", method: patch, path: list, body: map[string]any{"name": "Basics"},
			status: http.StatusForbidden, calls: []string{"Update " + testList + " Basics -"}, err: service.ErrForbidden},
		{name: "renaming to nothing", method: patch, path: list, body: map[string]any{"name": ""},
			status: http.StatusUnprocessableEntity, problem: "body.name"},
		{name: "deleting", method: del, path: list, status: http.StatusNoContent, calls: []string{"Delete " + testList}},
		{name: "a list id that is not a uuid", method: get, path: "/lists/mine", status: http.StatusUnprocessableEntity, problem: "path.id"},

		{name: "the items", method: get, path: list + "/items", status: http.StatusOK, calls: []string{"Entries " + testList}},
		{name: "the items of a list that is not there", method: get, path: list + "/items", status: http.StatusNotFound,
			calls: []string{"Entries " + testList}, err: service.ErrNotFound},
		{name: "putting a trick on a list", method: put, path: list + "/tricks/" + testTrick, status: http.StatusNoContent,
			calls: []string{"AddTrick " + testList + " " + testTrick}},
		{name: "adding a trick item with a note", method: post, path: list + "/items",
			body:   map[string]any{"id": fresh, "trickId": testTrick, "note": "eye height"},
			status: http.StatusOK, calls: []string{"AddItem " + testList + " " + fresh + " true eye height"}},
		{name: "adding a note", method: post, path: list + "/items", body: map[string]any{"id": fresh, "note": "Warm up"},
			status: http.StatusOK, calls: []string{"AddItem " + testList + " " + fresh + " false Warm up"}},
		{name: "adding an empty note", method: post, path: list + "/items", body: map[string]any{"id": fresh},
			status: http.StatusUnprocessableEntity, calls: []string{"AddItem " + testList + " " + fresh + " false "}, err: service.ErrInvalidListItem},
		{name: "adding an item under an id the client may not mint", method: post, path: list + "/items", body: map[string]any{"id": testV4, "note": "x"},
			status: http.StatusUnprocessableEntity, problem: "body.id"},
		{name: "adding an item under an id in use", method: post, path: list + "/items", body: map[string]any{"id": fresh, "note": "x"},
			status: http.StatusConflict, calls: []string{"AddItem " + testList + " " + fresh + " false x"}, err: service.ErrIDTaken},
		{name: "changing an item's note", method: put, path: list + "/items/" + testItem + "/note", body: map[string]any{"note": "Stretch"},
			status: http.StatusNoContent, calls: []string{"SetNote " + testList + " " + testItem + " Stretch"}},
		{name: "adding siteswaps", method: post, path: list + "/siteswaps", body: map[string]any{"notations": []string{"531", "441"}},
			status: http.StatusOK, calls: []string{"AddSiteswaps " + testList + " 2"}},
		{name: "adding no siteswaps", method: post, path: list + "/siteswaps", body: map[string]any{"notations": []string{}},
			status: http.StatusUnprocessableEntity, problem: "body.notations"},
		{name: "adding a siteswap that is not one", method: post, path: list + "/siteswaps", body: map[string]any{"notations": []string{"54"}},
			status: http.StatusUnprocessableEntity, calls: []string{"AddSiteswaps " + testList + " 1"}, err: service.ErrInvalidSiteswap},
		{name: "adding siteswaps to a new list", method: post, path: "/lists/" + fresh + "/siteswaps",
			body:   map[string]any{"notations": []string{"531", "441"}, "newList": map[string]any{"name": "Flashy", "visibility": "private", "icon": "star"}},
			status: http.StatusOK, calls: []string{"CreateWithSiteswaps " + fresh + " Flashy private star 2"}},
		{name: "adding a siteswap that is not one to a new list", method: post, path: "/lists/" + fresh + "/siteswaps",
			body:   map[string]any{"notations": []string{"54"}, "newList": map[string]any{"name": "Flashy", "visibility": "private"}},
			status: http.StatusUnprocessableEntity, calls: []string{"CreateWithSiteswaps " + fresh + " Flashy private - 1"}, err: service.ErrInvalidSiteswap},
		{name: "pasting patterns", method: post, path: list + "/siteswaps",
			body:   map[string]any{"patterns": []map[string]any{{"notation": "441", "name": "Shower"}, {"notation": "531"}}},
			status: http.StatusOK, calls: []string{"AddPatterns " + testList + " 2 false"}},
		{name: "a dry run of pasting patterns", method: post, path: list + "/siteswaps",
			body:   map[string]any{"patterns": []map[string]any{{"notation": "441"}}, "dryRun": true},
			status: http.StatusOK, calls: []string{"AddPatterns " + testList + " 1 true"}},
		{name: "pasting patterns to a list of someone else's", method: post, path: list + "/siteswaps",
			body:   map[string]any{"patterns": []map[string]any{{"notation": "441"}}},
			status: http.StatusNotFound, calls: []string{"AddPatterns " + testList + " 1 false"}, err: service.ErrNotFound},
		{name: "pasting a pattern without a notation", method: post, path: list + "/siteswaps",
			body: map[string]any{"patterns": []map[string]any{{"notation": "", "name": "Shower"}}}, status: http.StatusUnprocessableEntity, problem: "body.patterns[0].notation"},
		{name: "neither notations nor patterns", method: post, path: list + "/siteswaps",
			body: map[string]any{}, status: http.StatusUnprocessableEntity, problem: "body.notations"},
		{name: "both notations and patterns", method: post, path: list + "/siteswaps",
			body:   map[string]any{"notations": []string{"531"}, "patterns": []map[string]any{{"notation": "441"}}},
			status: http.StatusUnprocessableEntity, problem: "body.patterns"},
		{name: "a dry run of notations", method: post, path: list + "/siteswaps",
			body: map[string]any{"notations": []string{"531"}, "dryRun": true}, status: http.StatusUnprocessableEntity, problem: "body.dryRun"},
		{name: "patterns to a new list", method: post, path: "/lists/" + fresh + "/siteswaps",
			body:   map[string]any{"patterns": []map[string]any{{"notation": "441"}}, "newList": map[string]any{"name": "Flashy", "visibility": "private"}},
			status: http.StatusUnprocessableEntity, problem: "body.newList"},
		{name: "adding siteswaps to a new list under an id not minted for it", method: post, path: "/lists/01935f3b-7c4a-4def-8123-0123456789b2/siteswaps",
			body:   map[string]any{"notations": []string{"531"}, "newList": map[string]any{"name": "Flashy", "visibility": "private"}},
			status: http.StatusUnprocessableEntity, problem: "path.id"},
		{name: "adding siteswaps to a new list with no name", method: post, path: "/lists/" + fresh + "/siteswaps",
			body:   map[string]any{"notations": []string{"531"}, "newList": map[string]any{"name": "", "visibility": "private"}},
			status: http.StatusUnprocessableEntity, problem: "body.newList.name"},
		{name: "taking a trick off a list", method: del, path: list + "/tricks/" + testTrick, status: http.StatusNoContent,
			calls: []string{"RemoveTrick " + testList + " " + testTrick}},
		{name: "the pathway", method: get, path: list + "/pathway", status: http.StatusOK, calls: []string{"Pathway " + testList}},
		{name: "the pathway of a list that is not there", method: get, path: list + "/pathway", status: http.StatusNotFound,
			calls: []string{"Pathway " + testList}, err: service.ErrNotFound},
		{name: "making a list a pathway", method: put, path: list + "/mode", body: map[string]any{"mode": "pathway"},
			status: http.StatusOK, calls: []string{"SetMode " + testList + " pathway", read}},
		{name: "a mode that is not one", method: put, path: list + "/mode", body: map[string]any{"mode": "tree"},
			status: http.StatusUnprocessableEntity, problem: "body.mode"},
		{name: "adding an edge", method: put, path: list + "/edges/" + testItem + "/" + testTrick, status: http.StatusNoContent,
			calls: []string{"AddEdge " + testList + " " + testItem + " " + testTrick}},
		{name: "adding an edge that closes a cycle", method: put, path: list + "/edges/" + testItem + "/" + testTrick,
			status: http.StatusUnprocessableEntity, calls: []string{"AddEdge " + testList + " " + testItem + " " + testTrick}, err: service.ErrEdgeCycle},
		{name: "adding an edge signed out", method: put, path: list + "/edges/" + testItem + "/" + testTrick, noAuth: true,
			status: http.StatusUnauthorized},
		{name: "removing an edge", method: del, path: list + "/edges/" + testItem + "/" + testTrick, status: http.StatusNoContent,
			calls: []string{"RemoveEdge " + testList + " " + testItem + " " + testTrick}},
		{name: "ticking an item", method: put, path: list + "/items/" + testItem + "/tick", status: http.StatusNoContent,
			calls: []string{"Tick " + testList + " " + testItem + " true"}},
		{name: "unticking an item", method: del, path: list + "/items/" + testItem + "/tick", status: http.StatusNoContent,
			calls: []string{"Tick " + testList + " " + testItem + " false"}},
		{name: "removing an item", method: del, path: list + "/items/" + testItem, status: http.StatusNoContent,
			calls: []string{"RemoveItem " + testList + " " + testItem}},
		{name: "removing an item that is not there", method: del, path: list + "/items/" + testItem, status: http.StatusNotFound,
			calls: []string{"RemoveItem " + testList + " " + testItem}, err: service.ErrNotFound},
		{name: "moving an item", method: post, path: list + "/items/" + testItem + "/move", body: map[string]any{"after": "a0", "before": "a1"},
			status: http.StatusOK, calls: []string{"Move " + testList + " " + testItem + " a0 a1"}},
		{name: "moving an item to the start", method: post, path: list + "/items/" + testItem + "/move", body: map[string]any{"before": "a1"},
			status: http.StatusOK, calls: []string{"Move " + testList + " " + testItem + " - a1"}},
		{name: "moving next to items that changed", method: post, path: list + "/items/" + testItem + "/move", body: map[string]any{},
			status: http.StatusConflict, calls: []string{"Move " + testList + " " + testItem + " - -"}, err: service.ErrStaleNeighbours},
		{name: "keeping a sort as the list's order", method: put, path: list + "/order", body: map[string]any{"expectedItemIds": []string{testItem}, "itemIds": []string{testItem}},
			status: http.StatusNoContent, calls: []string{"SetOrder " + testList + " 1 1"}},
		{name: "keeping an order of items that changed", method: put, path: list + "/order", body: map[string]any{"expectedItemIds": []string{testItem}, "itemIds": []string{testItem}},
			status: http.StatusConflict, calls: []string{"SetOrder " + testList + " 1 1"}, err: service.ErrStaleNeighbours},
		{name: "an order with no items", method: put, path: list + "/order", body: map[string]any{"expectedItemIds": []string{testItem}, "itemIds": []string{}},
			status: http.StatusUnprocessableEntity, problem: "body.itemIds"},

		{name: "putting a goal on a list", method: put, path: list + "/goals/" + testGoal, status: http.StatusOK,
			calls: []string{"AddGoal " + testList + " " + testGoal, read}},
		{name: "taking a goal off a list", method: del, path: list + "/goals/" + testGoal, status: http.StatusOK,
			calls: []string{"RemoveGoal " + testList + " " + testGoal, read}},
		{name: "a goal id that is not a uuid", method: put, path: list + "/goals/next", status: http.StatusUnprocessableEntity, problem: "path.goalId"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &fakeLists{err: tc.err, getErr: tc.getErr}
			tc.run(t, newListAPI(t, f))
			assert.Equal(t, tc.calls, f.calls)
		})
	}
}

// TestPastedPatternsBody checks how what became of each pasted line is
// answered: the outcome, the trick it came to, and why a line was skipped.
func TestPastedPatternsBody(t *testing.T) {
	api := newListAPI(t, &fakeLists{})
	resp := api.Post("/lists/"+testList+"/siteswaps", testSession,
		map[string]any{"patterns": []map[string]any{{"notation": "441", "name": "Shower"}, {"notation": "54"}}})
	require.Equal(t, http.StatusOK, resp.Code, "body: %s", resp.Body.String())
	body := decodeBody[map[string]any](t, resp)
	assert.InDelta(t, 1, body["added"], 0)
	lines, ok := body["lines"].([]any)
	require.True(t, ok, "lines = %v", body["lines"])
	require.Len(t, lines, 2)
	assert.Equal(t, map[string]any{"notation": "441", "name": "Shower", "outcome": "created", "trickId": testTrick, "trickName": "Shower"}, lines[0])
	assert.Equal(t, map[string]any{"notation": "54", "outcome": "invalid", "error": service.ErrInvalidSiteswap.Error()}, lines[1])

	// A dry run has no id for the trick it would create.
	resp = api.Post("/lists/"+testList+"/siteswaps", testSession,
		map[string]any{"patterns": []map[string]any{{"notation": "441"}}, "dryRun": true})
	require.Equal(t, http.StatusOK, resp.Code, "body: %s", resp.Body.String())
	body = decodeBody[map[string]any](t, resp)
	assert.Equal(t, []any{map[string]any{"notation": "441", "outcome": "created"}}, body["lines"])

	resp = api.Post("/lists/"+testList+"/siteswaps", testSession,
		map[string]any{"patterns": []map[string]any{{"notation": "3"}}, "dryRun": true})
	require.Equal(t, http.StatusOK, resp.Code, "body: %s", resp.Body.String())
	body = decodeBody[map[string]any](t, resp)
	assert.Equal(t, []any{map[string]any{
		"notation": "3", "outcome": "reused", "trickId": testTrick, "trickName": "Cascade", "community": true,
	}}, body["lines"])

	// Notations are answered as before, without lines.
	resp = api.Post("/lists/"+testList+"/siteswaps", testSession, map[string]any{"notations": []string{"531"}})
	require.Equal(t, http.StatusOK, resp.Code, "body: %s", resp.Body.String())
	assert.NotContains(t, decodeBody[map[string]any](t, resp), "lines")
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
	fork := service.ListView{ForkedFromName: "Basics",
		ForkedFromID: mustID(testList)}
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
