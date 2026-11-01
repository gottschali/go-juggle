package web

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
)

// fakeTemplates stands in for the template service. Each call is
// recorded; err is what every call that can fail answers with.
type fakeTemplates struct {
	callLog
	err error
}

func (f *fakeTemplates) template(id pgtype.UUID) dbgen.PracticeTemplate {
	return dbgen.PracticeTemplate{ID: id, Name: "Warmup"}
}

func (f *fakeTemplates) List(context.Context, pgtype.UUID) ([]dbgen.PracticeTemplate, error) {
	f.record("List")
	return []dbgen.PracticeTemplate{f.template(mustID(testList))}, f.err
}

func (f *fakeTemplates) Get(_ context.Context, _, id pgtype.UUID) (dbgen.PracticeTemplate, error) {
	f.record("Get", id)
	return f.template(id), f.err
}

func (f *fakeTemplates) Create(_ context.Context, _, id pgtype.UUID, fields service.TemplateFields) (dbgen.PracticeTemplate, error) {
	f.record("Create", id, fields.Name)
	return f.template(id), f.err
}

func (f *fakeTemplates) FromSession(_ context.Context, _, sessionID, newID pgtype.UUID, fields service.TemplateFields) (dbgen.PracticeTemplate, error) {
	f.record("FromSession", sessionID, newID, fields.Name)
	return f.template(newID), f.err
}

func (f *fakeTemplates) FromList(_ context.Context, _, listID, newID pgtype.UUID, fields service.TemplateFields) (dbgen.PracticeTemplate, error) {
	f.record("FromList", listID, newID, fields.Name)
	return f.template(newID), f.err
}

func (f *fakeTemplates) Update(_ context.Context, _, id pgtype.UUID, fields service.TemplateFields) (dbgen.PracticeTemplate, error) {
	f.record("Update", id, fields.Name, text(fields.Description), text(fields.Icon))
	return f.template(id), f.err
}

func (f *fakeTemplates) SetConstraints(_ context.Context, _, id pgtype.UUID, c *service.TrickConstraints) (dbgen.PracticeTemplate, error) {
	f.record("SetConstraints", id, c != nil)
	return f.template(id), f.err
}

func (f *fakeTemplates) Delete(_ context.Context, _, id pgtype.UUID) error {
	f.record("Delete", id)
	return f.err
}

func (f *fakeTemplates) Entries(_ context.Context, _, templateID pgtype.UUID) ([]service.TemplateEntry, error) {
	f.record("Entries", templateID)
	return []service.TemplateEntry{{
		Item: dbgen.PracticeTemplateItem{ID: mustID(testLog)},
		Bar:  &service.Bar{Metric: dbgen.MetricCatches, Stat: dbgen.CriterionStatBest, Comparator: dbgen.ComparatorGte, Target: 20},
	}}, f.err
}

func (f *fakeTemplates) ViewEntry(_ context.Context, _ pgtype.UUID, item dbgen.PracticeTemplateItem) (service.TemplateEntry, error) {
	return service.TemplateEntry{Item: item, FromOverride: true}, nil
}

func (f *fakeTemplates) AddEntry(_ context.Context, _, templateID, itemID pgtype.UUID, e service.PlanEntry) (dbgen.PracticeTemplateItem, error) {
	f.record("AddEntry", templateID, itemID, e.Kind)
	return dbgen.PracticeTemplateItem{ID: itemID}, f.err
}

func (f *fakeTemplates) UpdateEntry(_ context.Context, _, itemID pgtype.UUID, note *string, bar *service.Bar, alarm bool) (dbgen.PracticeTemplateItem, error) {
	f.record("UpdateEntry", itemID, text(note), fmt.Sprintf("bar=%t", bar != nil), fmt.Sprintf("alarm=%t", alarm))
	return dbgen.PracticeTemplateItem{ID: itemID}, f.err
}

func (f *fakeTemplates) MoveEntry(_ context.Context, _, itemID pgtype.UUID, after, before *pgtype.UUID) (dbgen.PracticeTemplateItem, error) {
	f.record("MoveEntry", itemID, fmt.Sprintf("after=%t", after != nil), fmt.Sprintf("before=%t", before != nil))
	return dbgen.PracticeTemplateItem{ID: itemID}, f.err
}

func (f *fakeTemplates) RemoveEntry(_ context.Context, _, itemID pgtype.UUID) error {
	f.record("RemoveEntry", itemID)
	return f.err
}

func (f *fakeTemplates) Stamp(_ context.Context, _, templateID, planID pgtype.UUID, scheduledFor *time.Time) (dbgen.PracticeSession, error) {
	f.record("Stamp", templateID, planID, day(scheduledFor))
	return dbgen.PracticeSession{ID: planID}, f.err
}

func newTemplateAPI(t *testing.T, f *fakeTemplates) humatest.TestAPI {
	return newTestAPI(t, func(api huma.API) { registerTemplateRoutes(api, f, fakeAuth{}) })
}

// TestTemplateRoutes covers how each template route reads its request:
// the service call it makes, the resolver that tells a template's source
// apart, the requests it turns away before calling anything, and how a
// service's error becomes a status.
func TestTemplateRoutes(t *testing.T) {
	const (
		template = "/practice-templates/" + testList
		entry    = "/practice-template-entries/" + testLog
		fresh    = "01935f3b-7c4a-7def-8123-0123456789b3"
	)
	var (
		get, put, post, patch, del = http.MethodGet, http.MethodPut, http.MethodPost, http.MethodPatch, http.MethodDelete
		aBar                       = map[string]any{"metric": "catches", "stat": "best", "comparator": "gte", "target": 20}
		// Constraints that keep to five props.
		constraints = map[string]any{
			"props": []int{5}, "tagIds": []string{}, "difficulty": []int{1, 10},
			"pattern": map[string]any{
				"modes": map[string]any{}, "heights": map[string]any{}, "custom": []any{},
				"period": map[string]any{"mode": "range", "range": []int{1, 12}, "values": []int{}, "parity": "any"},
			},
		}
	)
	for _, tc := range []struct {
		routeCase
		err error
	}{
		{routeCase: routeCase{name: "the templates", method: get, path: "/practice-templates", status: http.StatusOK, calls: []string{"List"}}},
		{routeCase: routeCase{name: "the templates signed out", method: get, path: "/practice-templates", noAuth: true, status: http.StatusUnauthorized}},
		{routeCase: routeCase{name: "a template by hand", method: post, path: "/practice-templates", body: map[string]any{"id": fresh, "name": "Warmup"},
			status: http.StatusCreated, calls: []string{"Create " + fresh + " Warmup"}}},
		{routeCase: routeCase{name: "a template from a session", method: post, path: "/practice-templates",
			body:   map[string]any{"id": fresh, "name": "Warmup", "fromSessionId": testLog},
			status: http.StatusCreated, calls: []string{"FromSession " + testLog + " " + fresh + " Warmup"}}},
		{routeCase: routeCase{name: "a template from a list", method: post, path: "/practice-templates",
			body:   map[string]any{"id": fresh, "name": "Warmup", "fromListId": testList},
			status: http.StatusCreated, calls: []string{"FromList " + testList + " " + fresh + " Warmup"}}},
		{routeCase: routeCase{name: "a template from a session and a list", method: post, path: "/practice-templates",
			body:   map[string]any{"id": fresh, "name": "Warmup", "fromSessionId": testLog, "fromListId": testList},
			status: http.StatusUnprocessableEntity, problem: "body.fromListId"}},
		{routeCase: routeCase{name: "a template with no name", method: post, path: "/practice-templates", body: map[string]any{"id": fresh, "name": ""},
			status: http.StatusUnprocessableEntity, problem: "body.name"}},
		{routeCase: routeCase{name: "a template under a v4 id", method: post, path: "/practice-templates", body: map[string]any{"id": testV4, "name": "x"},
			status: http.StatusUnprocessableEntity, problem: "body.id"}},
		{routeCase: routeCase{name: "a name in use", method: post, path: "/practice-templates", body: map[string]any{"id": fresh, "name": "Warmup"},
			status: http.StatusConflict, calls: []string{"Create " + fresh + " Warmup"}}, err: service.ErrTemplateNameTaken},

		{routeCase: routeCase{name: "a template", method: get, path: template, status: http.StatusOK, calls: []string{"Get " + testList}}},
		{routeCase: routeCase{name: "a template that is not there", method: get, path: template, status: http.StatusNotFound, calls: []string{"Get " + testList}},
			err: service.ErrNotFound},
		{routeCase: routeCase{name: "changing a template", method: patch, path: template, body: map[string]any{"name": "Cool down", "description": nil, "icon": "star"},
			status: http.StatusOK, calls: []string{"Update " + testList + " Cool down - star"}}},
		{routeCase: routeCase{name: "renaming to nothing", method: patch, path: template, body: map[string]any{"name": "", "description": nil, "icon": nil},
			status: http.StatusUnprocessableEntity, problem: "body.name"}},
		{routeCase: routeCase{name: "setting constraints", method: put, path: template + "/constraints", body: map[string]any{"constraints": constraints},
			status: http.StatusOK, calls: []string{"SetConstraints " + testList + " true"}}},
		{routeCase: routeCase{name: "clearing constraints", method: put, path: template + "/constraints", body: map[string]any{},
			status: http.StatusOK, calls: []string{"SetConstraints " + testList + " false"}}},
		{routeCase: routeCase{name: "deleting", method: del, path: template, status: http.StatusNoContent, calls: []string{"Delete " + testList}}},

		{routeCase: routeCase{name: "the entries", method: get, path: template + "/entries", status: http.StatusOK, calls: []string{"Entries " + testList}}},
		{routeCase: routeCase{name: "adding a note", method: post, path: template + "/entries", body: map[string]any{"id": fresh, "kind": "note", "note": "stretch"},
			status: http.StatusCreated, calls: []string{"AddEntry " + testList + " " + fresh + " note"}}},
		{routeCase: routeCase{name: "adding an entry the service refuses", method: post, path: template + "/entries", body: map[string]any{"id": fresh, "kind": "trick"},
			status: http.StatusUnprocessableEntity, calls: []string{"AddEntry " + testList + " " + fresh + " trick"}}, err: service.ErrInvalidPlanItem},
		{routeCase: routeCase{name: "changing an entry", method: patch, path: entry, body: map[string]any{"note": "later", "bar": aBar, "alarm": true},
			status: http.StatusOK, calls: []string{"UpdateEntry " + testLog + " later bar=true alarm=true"}}},
		{routeCase: routeCase{name: "moving an entry", method: post, path: entry + "/move", body: map[string]any{"afterId": testTrick, "beforeId": nil},
			status: http.StatusOK, calls: []string{"MoveEntry " + testLog + " after=true before=false"}}},
		{routeCase: routeCase{name: "removing an entry", method: del, path: entry, status: http.StatusNoContent, calls: []string{"RemoveEntry " + testLog}}},

		{routeCase: routeCase{name: "planning a session from a template", method: post, path: template + "/plan", body: map[string]any{"id": fresh, "scheduledFor": "2026-10-05"},
			status: http.StatusCreated, calls: []string{"Stamp " + testList + " " + fresh + " 2026-10-05"}}},
		{routeCase: routeCase{name: "planning into up next", method: post, path: template + "/plan", body: map[string]any{"id": fresh},
			status: http.StatusCreated, calls: []string{"Stamp " + testList + " " + fresh + " -"}}},
		{routeCase: routeCase{name: "planning for a day that is not one", method: post, path: template + "/plan", body: map[string]any{"id": fresh, "scheduledFor": "soon"},
			status: http.StatusUnprocessableEntity}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &fakeTemplates{err: tc.err}
			tc.run(t, newTemplateAPI(t, f))
			assert.Equal(t, tc.calls, f.calls)
		})
	}
}

// TestTemplateEntryBody checks an entry says whether its bar is its own.
func TestTemplateEntryBody(t *testing.T) {
	entries := decodeBody[[]map[string]any](t, requireOK(t, newTemplateAPI(t, &fakeTemplates{}).Get("/practice-templates/"+testList+"/entries", testSession)))
	assert.Equal(t, "catches", entries[0]["bar"].(map[string]any)["metric"])
}
