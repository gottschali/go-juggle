package web

import (
	"context"
	"fmt"
	"maps"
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

// planFakes stands in for the plan and criterion services. Each call is
// recorded; err is what every call that can fail answers with.
type planFakes struct {
	callLog
	err error
}

// day is a scheduled day as a recorded call shows it, or "-" for none.
func day(t *time.Time) string {
	if t == nil {
		return "-"
	}
	return t.Format(time.DateOnly)
}

func (f *planFakes) List(context.Context, pgtype.UUID) ([]dbgen.PracticeSession, error) {
	f.record("List")
	return []dbgen.PracticeSession{{ID: mustID(testList)}}, f.err
}

func (f *planFakes) UpNext(context.Context, pgtype.UUID) (dbgen.PracticeSession, error) {
	f.record("UpNext")
	return dbgen.PracticeSession{ID: mustID(testList)}, f.err
}

func (f *planFakes) Create(_ context.Context, _, id pgtype.UUID, scheduledFor *time.Time, location, note *string) (dbgen.PracticeSession, error) {
	f.record("Create", id, day(scheduledFor), text(location), text(note))
	return dbgen.PracticeSession{ID: id}, f.err
}

func (f *planFakes) Reschedule(_ context.Context, _, id pgtype.UUID, scheduledFor *time.Time) (dbgen.PracticeSession, error) {
	f.record("Reschedule", id, day(scheduledFor))
	return dbgen.PracticeSession{ID: id}, f.err
}

func (f *planFakes) Start(_ context.Context, _, id pgtype.UUID, startedAt time.Time) (dbgen.PracticeSession, error) {
	f.record("Start", id, startedAt.UTC().Format(time.RFC3339))
	return dbgen.PracticeSession{ID: id}, f.err
}

func (f *planFakes) Delete(_ context.Context, _, id pgtype.UUID) error {
	f.record("Delete", id)
	return f.err
}

func (f *planFakes) Entries(_ context.Context, _, sessionID pgtype.UUID) ([]service.EntryView, error) {
	f.record("Entries", sessionID)
	view, _ := f.ViewEntry(context.Background(), pgtype.UUID{}, dbgen.PlanItem{ID: mustID(testLog)})
	return []service.EntryView{view}, f.err
}

func (f *planFakes) SortEntries(_ context.Context, _, sessionID pgtype.UUID) ([]dbgen.PlanItem, error) {
	f.record("SortEntries", sessionID)
	return nil, f.err
}

func (f *planFakes) AddEntry(_ context.Context, _, planID, itemID pgtype.UUID, e service.PlanEntry) (dbgen.PlanItem, error) {
	f.record("AddEntry", planID, itemID, e.Kind, fmt.Sprintf("alarm=%t", e.Alarm), fmt.Sprintf("bar=%t", e.Bar != nil))
	return dbgen.PlanItem{ID: itemID}, f.err
}

func (f *planFakes) UpdateEntry(_ context.Context, _, itemID pgtype.UUID, note *string, bar *service.Bar, alarm bool) (dbgen.PlanItem, error) {
	f.record("UpdateEntry", itemID, text(note), fmt.Sprintf("bar=%t", bar != nil), fmt.Sprintf("alarm=%t", alarm))
	return dbgen.PlanItem{ID: itemID}, f.err
}

func (f *planFakes) MoveEntry(_ context.Context, _, itemID pgtype.UUID, after, before *pgtype.UUID) (dbgen.PlanItem, error) {
	f.record("MoveEntry", itemID, fmt.Sprintf("after=%t", after != nil), fmt.Sprintf("before=%t", before != nil))
	return dbgen.PlanItem{ID: itemID}, f.err
}

func (f *planFakes) SetEntryState(_ context.Context, _, itemID pgtype.UUID, completed, skipped *time.Time) (dbgen.PlanItem, error) {
	f.record("SetEntryState", itemID, completed != nil, skipped != nil)
	return dbgen.PlanItem{ID: itemID}, f.err
}

func (f *planFakes) SetEntryPyramid(_ context.Context, _, itemID pgtype.UUID, p *service.PyramidSettings) (dbgen.PlanItem, error) {
	f.record("SetEntryPyramid", itemID, p != nil)
	return dbgen.PlanItem{ID: itemID}, f.err
}

func (f *planFakes) RemoveEntry(_ context.Context, _, itemID pgtype.UUID) error {
	f.record("RemoveEntry", itemID)
	return f.err
}

func (f *planFakes) SendToWatch(_ context.Context, _, id pgtype.UUID, send bool) (service.WatchState, error) {
	f.record("SendToWatch", id, send)
	return service.WatchState{}, f.err
}

func (f *planFakes) WatchState(_ context.Context, _, id pgtype.UUID) (service.WatchState, error) {
	f.record("WatchState", id)
	return service.WatchState{Changed: true}, f.err
}

// ViewEntry answers with a bar and how far the session is along it.
func (f *planFakes) ViewEntry(_ context.Context, _ pgtype.UUID, item dbgen.PlanItem) (service.EntryView, error) {
	return service.EntryView{
		Item:     item,
		Bar:      &service.Bar{Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatBest, Comparator: dbgen.ComparatorGte, Target: 20},
		Progress: &service.GateProgress{Achieved: 12, Target: 20},
	}, nil
}

func (f *planFakes) Set(_ context.Context, _, id, trickID pgtype.UUID, bar service.Bar) (dbgen.PracticeCriterion, error) {
	f.record("SetCriterion", id, trickID, bar.Metric, bar.Target)
	return dbgen.PracticeCriterion{ID: id, TrickID: trickID, Metric: bar.Metric, Stat: bar.Stat, Comparator: bar.Comparator}, f.err
}

func (f *planFakes) Get(_ context.Context, _, trickID pgtype.UUID) (dbgen.PracticeCriterion, error) {
	f.record("GetCriterion", trickID)
	return dbgen.PracticeCriterion{TrickID: trickID}, f.err
}

func (f *planFakes) DeleteCriterion(trickID pgtype.UUID) error {
	f.record("DeleteCriterion", trickID)
	return f.err
}

func (f *planFakes) Suggest(_ context.Context, _, trickID pgtype.UUID, side *dbgen.HandSide) (*service.Suggestion, error) {
	s := "-"
	if side != nil {
		s = string(*side)
	}
	f.record("Suggest", trickID, s)
	if f.err != nil {
		return nil, f.err
	}
	return &service.Suggestion{Bar: service.Bar{Metric: dbgen.MetricCatches, Target: 15}, Sessions: 6, Best: 40, Typical: 15}, nil
}

// planCriteria is the criterion service as the plan fakes answer for it;
// both services have a Delete and a List, with different arguments.
type planCriteria struct{ *planFakes }

func (c planCriteria) List(context.Context, pgtype.UUID) ([]dbgen.PracticeCriterion, error) {
	c.record("ListCriteria")
	return []dbgen.PracticeCriterion{{TrickID: mustID(testTrick)}}, c.err
}

func (c planCriteria) Delete(_ context.Context, _, trickID pgtype.UUID) error {
	return c.DeleteCriterion(trickID)
}

func newPlanAPI(t *testing.T, f *planFakes) humatest.TestAPI {
	return newTestAPI(t, func(api huma.API) { registerPlanRoutes(api, f, planCriteria{f}, fakeAuth{}) })
}

// TestPlanRoutes covers how each plan and criterion route reads its
// request: the service call it makes, the requests it turns away before
// calling anything, and how a service's error becomes a status.
func TestPlanRoutes(t *testing.T) {
	const (
		plan  = "/practice-plans/" + testList
		entry = "/practice-plan-entries/" + testLog
	)
	var (
		get, put, post, patch, del = http.MethodGet, http.MethodPut, http.MethodPost, http.MethodPatch, http.MethodDelete
		aBar                       = map[string]any{"metric": "catches", "stat": "best", "comparator": "gte", "target": 20}
		newEntry                   = func(extra map[string]any) map[string]any {
			body := map[string]any{"id": testLog, "kind": "note", "note": "warm up"}
			maps.Copy(body, extra)
			return body
		}
	)
	for _, tc := range []struct {
		routeCase
		err error
	}{
		{name: "the plans", method: get, path: "/practice-plans", status: http.StatusOK, calls: []string{"List"}},
		{name: "the plans signed out", method: get, path: "/practice-plans", noAuth: true, status: http.StatusUnauthorized},
		{name: "up next", method: get, path: "/practice-plans/up-next", status: http.StatusOK, calls: []string{"UpNext"}},
		{name: "a plan for a day", method: post, path: "/practice-plans",
			body:   map[string]any{"id": testList, "scheduledFor": "2026-10-05", "location": "garage", "note": "easy"},
			status: http.StatusCreated, calls: []string{"Create " + testList + " 2026-10-05 garage easy"}},
		{name: "a plan for no day", method: post, path: "/practice-plans", body: map[string]any{"id": testList},
			status: http.StatusCreated, calls: []string{"Create " + testList + " - - -"}},
		{name: "a plan for a day that is not one", method: post, path: "/practice-plans",
			body: map[string]any{"id": testList, "scheduledFor": "tomorrow"}, status: http.StatusUnprocessableEntity},
		{name: "a plan with a v4 id", method: post, path: "/practice-plans", body: map[string]any{"id": testV4},
			status: http.StatusUnprocessableEntity, problem: "body.id"},
		{name: "moving a plan to another day", method: patch, path: plan, body: map[string]any{"scheduledFor": "2026-10-06"},
			status: http.StatusOK, calls: []string{"Reschedule " + testList + " 2026-10-06"}},
		{name: "moving a plan back to up next", method: patch, path: plan, body: map[string]any{"scheduledFor": nil},
			status: http.StatusOK, calls: []string{"Reschedule " + testList + " -"}},
		{name: "moving a plan to a day that is not one", method: patch, path: plan, body: map[string]any{"scheduledFor": "6/10"},
			status: http.StatusUnprocessableEntity},
		{name: "starting a plan", method: post, path: plan + "/start", body: map[string]any{"startedAt": "2026-10-05T09:00:00Z"},
			status: http.StatusOK, calls: []string{"Start " + testList + " 2026-10-05T09:00:00Z"}},
		{name: "sending a plan to the watch", method: http.MethodPut, path: plan + "/watch", body: map[string]any{"send": true},
			status: http.StatusOK, calls: []string{"SendToWatch " + testList + " true"}},
		{name: "taking a plan back", method: http.MethodPut, path: plan + "/watch", body: map[string]any{"send": false},
			status: http.StatusOK, calls: []string{"SendToWatch " + testList + " false"}},
		{name: "asking where a plan is", method: http.MethodGet, path: plan + "/watch",
			status: http.StatusOK, calls: []string{"WatchState " + testList}},
		{name: "starting a plan at no time", method: post, path: plan + "/start", body: map[string]any{"startedAt": "now"},
			status: http.StatusUnprocessableEntity, problem: "body.startedAt"},
		{name: "starting a plan that has started", method: post, path: plan + "/start", body: map[string]any{"startedAt": "2026-10-05T09:00:00Z"},
			status: http.StatusConflict, calls: []string{"Start " + testList + " 2026-10-05T09:00:00Z"}, err: service.ErrSessionEnded},
		{name: "deleting a plan", method: del, path: plan, status: http.StatusNoContent, calls: []string{"Delete " + testList}},
		{name: "deleting a plan that is not there", method: del, path: plan, status: http.StatusNotFound,
			calls: []string{"Delete " + testList}, err: service.ErrNotFound},

		{name: "a plan's entries", method: get, path: "/practice-sessions/" + testList + "/plan", status: http.StatusOK,
			calls: []string{"Entries " + testList}},
		{name: "sorting a plan", method: post, path: "/practice-sessions/" + testList + "/plan/sort", status: http.StatusOK,
			calls: []string{"SortEntries " + testList, "Entries " + testList}},
		{name: "sorting a plan that is not there", method: post, path: "/practice-sessions/" + testList + "/plan/sort", status: http.StatusNotFound,
			calls: []string{"SortEntries " + testList}, err: service.ErrNotFound},
		{name: "adding a note", method: post, path: "/practice-sessions/" + testList + "/plan", body: newEntry(nil), status: http.StatusCreated,
			calls: []string{"AddEntry " + testList + " " + testLog + " note alarm=false bar=false"}},
		{name: "adding an entry with its own bar and an alarm", method: post, path: "/practice-sessions/" + testList + "/plan",
			body:   newEntry(map[string]any{"kind": "trick", trickIDKey: testTrick, "alarm": true, "bar": aBar}),
			status: http.StatusCreated, calls: []string{"AddEntry " + testList + " " + testLog + " trick alarm=true bar=true"}},
		{name: "adding an entry of a kind that is not one", method: post, path: "/practice-sessions/" + testList + "/plan",
			body: newEntry(map[string]any{"kind": "joke"}), status: http.StatusUnprocessableEntity, problem: "body.kind"},
		{name: "adding an entry with a bar of no target", method: post, path: "/practice-sessions/" + testList + "/plan",
			body:   newEntry(map[string]any{"bar": map[string]any{"metric": "catches", "stat": "best", "comparator": "gte", "target": 0}}),
			status: http.StatusUnprocessableEntity, problem: "body.bar.target"},
		{name: "adding an entry the service refuses", method: post, path: "/practice-sessions/" + testList + "/plan", body: newEntry(nil),
			status: http.StatusUnprocessableEntity, calls: []string{"AddEntry " + testList + " " + testLog + " note alarm=false bar=false"}, err: service.ErrInvalidPlanItem},
		{name: "changing an entry", method: patch, path: entry, body: map[string]any{"note": "later", "bar": aBar, "alarm": true},
			status: http.StatusOK, calls: []string{"UpdateEntry " + testLog + " later bar=true alarm=true"}},
		{name: "moving an entry", method: post, path: entry + "/move", body: map[string]any{"afterId": testTrick, "beforeId": nil},
			status: http.StatusOK, calls: []string{"MoveEntry " + testLog + " after=true before=false"}},
		{name: "moving an entry next to neighbours that changed", method: post, path: entry + "/move", body: map[string]any{"afterId": nil, "beforeId": nil},
			status: http.StatusConflict, calls: []string{"MoveEntry " + testLog + " after=false before=false"}, err: service.ErrStaleNeighbours},
		{name: "ticking an entry off", method: post, path: entry + "/state", body: map[string]any{"completedAt": "2026-10-05T09:00:00Z", "skippedAt": nil},
			status: http.StatusOK, calls: []string{"SetEntryState " + testLog + " true false"}},
		{name: "removing an entry", method: del, path: entry, status: http.StatusNoContent, calls: []string{"RemoveEntry " + testLog}},

		{name: "the criteria", method: get, path: "/practice-criteria", status: http.StatusOK, calls: []string{"ListCriteria"}},
		{name: "a trick's criterion", method: get, path: "/tricks/" + testTrick + "/criterion", status: http.StatusOK,
			calls: []string{"GetCriterion " + testTrick}},
		{name: "a trick with no criterion", method: get, path: "/tricks/" + testTrick + "/criterion", status: http.StatusNotFound,
			calls: []string{"GetCriterion " + testTrick}, err: service.ErrNotFound},
		{name: "setting a criterion", method: put, path: "/tricks/" + testTrick + "/criterion", body: map[string]any{"id": testLog, "bar": aBar},
			status: http.StatusOK, calls: []string{"SetCriterion " + testLog + " " + testTrick + " catches 20"}},
		{name: "setting a criterion with a stat that is not one", method: put, path: "/tricks/" + testTrick + "/criterion",
			body:   map[string]any{"id": testLog, "bar": map[string]any{"metric": "catches", "stat": "worst", "comparator": "gte", "target": 20}},
			status: http.StatusUnprocessableEntity, problem: "body.bar.stat"},
		{name: "setting a criterion the service refuses", method: put, path: "/tricks/" + testTrick + "/criterion", body: map[string]any{"id": testLog, "bar": aBar},
			status: http.StatusUnprocessableEntity, calls: []string{"SetCriterion " + testLog + " " + testTrick + " catches 20"}, err: service.ErrInvalidCriterion},
		{name: "removing a criterion", method: del, path: "/tricks/" + testTrick + "/criterion", status: http.StatusNoContent,
			calls: []string{"DeleteCriterion " + testTrick}},
		{name: "a suggestion", method: get, path: "/tricks/" + testTrick + "/criterion/suggestion", status: http.StatusOK,
			calls: []string{"Suggest " + testTrick + " -"}},
		{name: "a suggestion for the left hand", method: get, path: "/tricks/" + testTrick + "/criterion/suggestion?side=left", status: http.StatusOK,
			calls: []string{"Suggest " + testTrick + " left"}},
		{name: "a suggestion for a hand that is not one", method: get, path: "/tricks/" + testTrick + "/criterion/suggestion?side=middle",
			status: http.StatusUnprocessableEntity, problem: "query.side"},
		{name: "a suggestion that fails", method: get, path: "/tricks/" + testTrick + "/criterion/suggestion", status: http.StatusInternalServerError,
			calls: []string{"Suggest " + testTrick + " -"}, err: errBoom},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &planFakes{err: tc.err}
			tc.run(t, newPlanAPI(t, f))
			assert.Equal(t, tc.calls, f.calls)
		})
	}
}

// TestPlanEntryBody checks an entry says where the session stands against
// its bar.
func TestPlanEntryBody(t *testing.T) {
	resp := newPlanAPI(t, &planFakes{}).Get("/practice-sessions/"+testList+"/plan", testSession)
	require.Equal(t, http.StatusOK, resp.Code, "body: %s", resp.Body.String())
	entries := decodeBody[[]map[string]any](t, resp)
	require.Len(t, entries, 1)
	assert.InDelta(t, 12, entries[0]["achieved"], 1e-9)
	assert.Equal(t, "catches", entries[0]["bar"].(map[string]any)["metric"])
}

// TestCriterionSuggestionBody checks a suggestion carries its bar and the
// sessions it was read from.
func TestCriterionSuggestionBody(t *testing.T) {
	resp := newPlanAPI(t, &planFakes{}).Get("/tricks/"+testTrick+"/criterion/suggestion", testSession)
	require.Equal(t, http.StatusOK, resp.Code, "body: %s", resp.Body.String())
	body := decodeBody[map[string]any](t, resp)
	assert.EqualValues(t, 6, body["sessions"])
	assert.InDelta(t, 15, body["bar"].(map[string]any)["target"], 1e-9)
}
