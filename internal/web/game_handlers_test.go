package web

import (
	"context"
	"net/http"
	"testing"

	"github.com/danielgtaylor/huma/v2"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"

	"github.com/gottschali/go-juggle/internal/service"
)

// fakeGame stands in for the service behind the game routes.
type fakeGame struct{ *fakeAccount }

func (f fakeGame) Get(context.Context, pgtype.UUID) (service.GameRecords, error) {
	f.record("GetGameRecords")
	return service.GameRecords{ClearedLevel: 3}, f.err
}

func (f fakeGame) Raise(_ context.Context, _ pgtype.UUID, r service.GameRecords) (service.GameRecords, error) {
	f.record("RaiseGameRecords", r.ClearedLevel, r.HardcoreBest)
	return r, f.err
}

// TestGameRoutes covers the Siteswap Game record routes.
func TestGameRoutes(t *testing.T) {
	for _, tc := range []routeCase{
		{name: "the records", method: http.MethodGet, path: "/game-records", status: http.StatusOK, calls: []string{"GetGameRecords"}},
		{name: "the records signed out", method: http.MethodGet, path: "/game-records", noAuth: true, status: http.StatusUnauthorized},
		{name: "raising them", method: http.MethodPut, path: "/game-records", body: map[string]any{"clearedLevel": 4, "hardcoreBest": 2},
			status: http.StatusOK, calls: []string{"RaiseGameRecords 4 2"}},
		{name: "raising them signed out", method: http.MethodPut, path: "/game-records", noAuth: true, body: map[string]any{"clearedLevel": 1, "hardcoreBest": 0},
			status: http.StatusUnauthorized},
		{name: "a negative level", method: http.MethodPut, path: "/game-records", body: map[string]any{"clearedLevel": -1, "hardcoreBest": 0},
			status: http.StatusUnprocessableEntity, problem: "body.clearedLevel"},
		{name: "a level past any there is", method: http.MethodPut, path: "/game-records", body: map[string]any{"clearedLevel": 0, "hardcoreBest": 101},
			status: http.StatusUnprocessableEntity, problem: "body.hardcoreBest"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &fakeAccount{}
			tc.run(t, newTestAPI(t, func(api huma.API) { registerGameRoutes(api, fakeGame{f}, f) }))
			assert.Equal(t, tc.calls, f.calls)
		})
	}
}
