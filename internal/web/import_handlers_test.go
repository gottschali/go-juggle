package web

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"

	"github.com/gottschali/go-juggle/internal/service"
)

// fakeImports stands in for the import service. Each call is recorded;
// err is what the call answers with.
type fakeImports struct {
	callLog
	err error
}

func (f *fakeImports) Plan(_ context.Context, _ pgtype.UUID, records []service.ImportRecord, skipped []service.ImportSkip, loc *time.Location) (service.ImportPlan, error) {
	f.record("Plan", len(records), len(skipped), loc)
	return service.ImportPlan{
		Tricks: []service.ImportTrick{
			{Name: "3 ball cascade", Siteswap: "3", Logs: []service.ImportLog{{Metric: "catches", Value: 100, PerformedAt: time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC), Duplicate: true}}},
			{Name: "Box", Existing: mustID(testTrick), ExistingName: "Box"},
		},
		Skipped: []service.ImportSkip{{Line: 4, Reason: "no date"}},
	}, f.err
}

func (f *fakeImports) Commit(_ context.Context, _ pgtype.UUID, tricks []service.ImportTrick, tag string) (service.ImportResult, error) {
	var names strings.Builder
	for _, t := range tricks {
		fmt.Fprintf(&names, "%s/%s/%d", t.Name, t.Siteswap, len(t.Logs))
	}
	f.record("Commit", len(tricks), tag, names.String())
	return service.ImportResult{TricksCreated: 1, LogsAdded: 2}, f.err
}

// TestImportRoutes covers the CSV import's two steps: reading the file
// into a plan, and committing a reviewed one.
func TestImportRoutes(t *testing.T) {
	const csv = "date,trick name,catches\n2026-10-01,3 ball cascade,100\n2026-10-02,box,50\nyesterday,531,3\n"
	for _, tc := range []struct {
		routeCase
		err error
	}{
		{routeCase: routeCase{name: "previewing", method: http.MethodPost, path: "/import/practice-csv/preview", body: map[string]any{"csv": csv},
			status: http.StatusOK, calls: []string{"Plan 2 1 UTC"}}},
		{routeCase: routeCase{name: "previewing in a time zone", method: http.MethodPost, path: "/import/practice-csv/preview", body: map[string]any{"csv": csv, "tz": "Europe/Zurich"},
			status: http.StatusOK, calls: []string{"Plan 2 1 Europe/Zurich"}}},
		{routeCase: routeCase{name: "previewing in a time zone that is not one", method: http.MethodPost, path: "/import/practice-csv/preview", body: map[string]any{"csv": csv, "tz": "Mars/Base"},
			status: http.StatusUnprocessableEntity}},
		{routeCase: routeCase{name: "previewing an empty file", method: http.MethodPost, path: "/import/practice-csv/preview", body: map[string]any{"csv": ""},
			status: http.StatusUnprocessableEntity, problem: "body.csv"}},
		{routeCase: routeCase{name: "previewing a file with no trick column", method: http.MethodPost, path: "/import/practice-csv/preview", body: map[string]any{"csv": "catches,date\n3,2026-10-01\n"},
			status: http.StatusUnprocessableEntity}},
		{routeCase: routeCase{name: "previewing a plan the service refuses", method: http.MethodPost, path: "/import/practice-csv/preview", body: map[string]any{"csv": csv},
			status: http.StatusUnprocessableEntity, calls: []string{"Plan 2 1 UTC"}}, err: service.ErrInvalidImport},
		{routeCase: routeCase{name: "previewing signed out", method: http.MethodPost, path: "/import/practice-csv/preview", body: map[string]any{"csv": csv}, noAuth: true,
			status: http.StatusUnauthorized}},

		{routeCase: routeCase{name: "importing", method: http.MethodPost, path: "/import/practice-csv",
			body: map[string]any{"tag": "imported", "tricks": []any{map[string]any{
				"name": "Box", "siteswap": " 441 ", "existingTrickId": testTrick, "videos": []string{}, "notes": []string{},
				"logs": []any{map[string]any{"metric": "catches", "value": 10, "performedAt": "2026-10-01T00:00:00Z"}},
			}}},
			status: http.StatusOK, calls: []string{"Commit 1 imported Box/441/1"}}},
		{routeCase: routeCase{name: "importing a log of a metric that is not one", method: http.MethodPost, path: "/import/practice-csv",
			body: map[string]any{"tricks": []any{map[string]any{
				"name": "Box", "siteswap": "", "videos": []string{}, "notes": []string{},
				"logs": []any{map[string]any{"metric": "laps", "value": 10, "performedAt": "2026-10-01T00:00:00Z"}},
			}}},
			status: http.StatusUnprocessableEntity, problem: "body.tricks[0].logs[0].metric"}},
		{routeCase: routeCase{name: "importing what the service refuses", method: http.MethodPost, path: "/import/practice-csv", body: map[string]any{"tricks": []any{}},
			status: http.StatusUnprocessableEntity, calls: []string{"Commit 0  "}}, err: service.ErrInvalidImport},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &fakeImports{err: tc.err}
			tc.run(t, newTestAPI(t, func(api huma.API) { registerImportRoutes(api, f, fakeAuth{}) }))
			assert.Equal(t, tc.calls, f.calls)
		})
	}
}

// TestImportPlanBody checks a plan says which logs the trick has already
// and which trick an entry goes to.
func TestImportPlanBody(t *testing.T) {
	api := newTestAPI(t, func(api huma.API) { registerImportRoutes(api, &fakeImports{}, fakeAuth{}) })
	plan := decodeBody[map[string]any](t, requireOK(t, api.Post("/import/practice-csv/preview", testSession, map[string]any{"csv": "date,trick name,catches\n2026-10-01,box,5\n"})))
	tricks := plan["tricks"].([]any)
	first, second := tricks[0].(map[string]any), tricks[1].(map[string]any)
	assert.Equal(t, true, first["logs"].([]any)[0].(map[string]any)["duplicate"])
	assert.NotContains(t, first, "existingTrickId")
	assert.Equal(t, testTrick, second["existingTrickId"])
	assert.Len(t, plan["skipped"], 1)
}
