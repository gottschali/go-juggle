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
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
)

// statsFakes stands in for the services the stats routes call. Each call is
// recorded; err is what the stats service answers with.
type statsFakes struct {
	callLog
	err error
	// samePattern is the user's tricks for the trick's pattern, the trick
	// itself among them.
	samePattern []dbgen.Trick
	// achieved is what the goal service says was achieved.
	achieved []service.GoalAchievement
}

func (f *statsFakes) MatchTricksByPractice(context.Context, pgtype.UUID, service.PracticeFilter) ([]pgtype.UUID, error) {
	f.record("MatchTricksByPractice")
	return []pgtype.UUID{mustID(testTrick)}, f.err
}

func (f *statsFakes) GlobalStats(context.Context, pgtype.UUID) (dbgen.GlobalStatsRow, error) {
	f.record("GlobalStats")
	return dbgen.GlobalStatsRow{TotalLogs: 4, TotalAttempts: 40}, f.err
}

func (f *statsFakes) Activity(_ context.Context, _ pgtype.UUID, loc *time.Location, from, to time.Time) ([]service.DayActivity, error) {
	f.record("Activity", loc, from.Format(time.DateOnly), to.Format(time.DateOnly))
	return []service.DayActivity{{Date: "2026-10-01", Logs: 2, Sessions: 1, Seconds: 90}}, f.err
}

func (f *statsFakes) Streak(context.Context, pgtype.UUID, *time.Location, time.Time) (service.Streak, error) {
	return service.Streak{Current: 3, Longest: 5, PracticedToday: true}, nil
}

func (f *statsFakes) Snooze(_ context.Context, _, trickID pgtype.UUID) (time.Time, error) {
	f.record("Snooze", trickID)
	return time.Date(2026, 10, 8, 0, 0, 0, 0, time.UTC), f.err
}

func (f *statsFakes) Unsnooze(_ context.Context, _, trickID pgtype.UUID) error {
	f.record("Unsnooze", trickID)
	return f.err
}

func (f *statsFakes) TrickStats(_ context.Context, _, trickID pgtype.UUID) ([]service.MetricStats, error) {
	f.record("TrickStats", trickID)
	return []service.MetricStats{{Metric: dbgen.MetricCatches, TotalAttempts: 7}}, f.err
}

func (f *statsFakes) CombinedStats(_ context.Context, _ pgtype.UUID, ids []pgtype.UUID) ([]service.MetricStats, error) {
	f.record("CombinedStats", len(ids))
	return []service.MetricStats{{Metric: dbgen.MetricCatches, TotalAttempts: 9}}, f.err
}

func (f *statsFakes) LeastRecentlyPracticedConstrained(_ context.Context, _ service.ConstraintKeeper, _ pgtype.UUID, limit int32, excludeSnoozed bool, c *service.TrickConstraints) ([]dbgen.LeastRecentlyPracticedTricksRow, error) {
	f.record("LeastRecentlyPracticed", limit, fmt.Sprintf("snoozed-out=%t", excludeSnoozed), fmt.Sprintf("constrained=%t", c != nil))
	return []dbgen.LeastRecentlyPracticedTricksRow{{Trick: dbgen.Trick{ID: mustID(testTrick), OwnerID: testUser}}}, f.err
}

// Constraints is the session service's one call here.
func (f *statsFakes) Constraints(_ context.Context, _, id pgtype.UUID) (*service.TrickConstraints, error) {
	f.record("Constraints", id)
	return &service.TrickConstraints{}, f.err
}

func (f *statsFakes) Achievements(context.Context, pgtype.UUID) ([]service.GoalAchievement, error) {
	return f.achieved, nil
}

// statsTrickFake is the trick service as the stats routes use it.
type statsTrickFake struct {
	service.ConstraintKeeper
	*statsFakes
}

func (f statsTrickFake) ViewsByID(_ context.Context, ids []pgtype.UUID) (map[pgtype.UUID]service.TrickView, error) {
	views := map[pgtype.UUID]service.TrickView{}
	for _, id := range ids {
		views[id] = service.TrickView{Siteswap: "531"}
	}
	return views, nil
}

func (f statsTrickFake) Views(_ context.Context, list []dbgen.Trick) ([]service.TrickView, error) {
	return mapAll(list, func(t dbgen.Trick) service.TrickView { return service.TrickView{Trick: t, Siteswap: "531"} }), nil
}

func (f statsTrickFake) View(_ context.Context, t dbgen.Trick) (service.TrickView, error) {
	return service.TrickView{Trick: t, Siteswap: "531"}, nil
}

func (f statsTrickFake) GetReadable(_ context.Context, _, id pgtype.UUID) (dbgen.Trick, error) {
	f.record("GetReadable", id)
	return dbgen.Trick{ID: id}, f.err
}

func (f statsTrickFake) SamePattern(context.Context, pgtype.UUID, string) ([]dbgen.Trick, error) {
	return f.samePattern, nil
}

func newStatsAPI(t *testing.T, f *statsFakes) humatest.TestAPI {
	return newTestAPI(t, func(api huma.API) {
		registerStatsRoutes(api, f, statsTrickFake{statsFakes: f}, f, f, fakeAuth{})
	})
}

// TestStatsRoutes covers how each stats route reads its request: the
// service call it makes, the requests it turns away before calling
// anything, and how a service's error becomes a status.
func TestStatsRoutes(t *testing.T) {
	const trick = "/tricks/" + testTrick
	for _, tc := range []struct {
		routeCase
		err error
	}{
		{name: "the summary", method: http.MethodGet, path: "/stats/summary", status: http.StatusOK, calls: []string{"GlobalStats"}},
		{name: "the summary signed out", method: http.MethodGet, path: "/stats/summary", noAuth: true, status: http.StatusUnauthorized},
		{name: "the summary fails", method: http.MethodGet, path: "/stats/summary", status: http.StatusInternalServerError, calls: []string{"GlobalStats"},
			err: errBoom},

		{name: "activity", method: http.MethodGet, path: "/stats/activity?from=2026-10-01&to=2026-10-31&tz=Europe/Zurich",
			status: http.StatusOK, calls: []string{"Activity Europe/Zurich 2026-10-01 2026-10-31"}},
		{name: "activity in UTC by default", method: http.MethodGet, path: "/stats/activity?from=2026-10-01&to=2026-10-31",
			status: http.StatusOK, calls: []string{"Activity UTC 2026-10-01 2026-10-31"}},
		{name: "a time zone that is not one", method: http.MethodGet, path: "/stats/activity?from=2026-10-01&to=2026-10-31&tz=Mars/Base",
			status: http.StatusUnprocessableEntity},
		{name: "from after to", method: http.MethodGet, path: "/stats/activity?from=2026-10-31&to=2026-10-01",
			status: http.StatusUnprocessableEntity},
		{name: "a range over three years", method: http.MethodGet, path: "/stats/activity?from=2020-01-01&to=2026-10-01",
			status: http.StatusUnprocessableEntity},
		{name: "activity without a range", method: http.MethodGet, path: "/stats/activity",
			status: http.StatusUnprocessableEntity, problem: "query.from"},
		{name: "from that is not a date", method: http.MethodGet, path: "/stats/activity?from=yesterday&to=2026-10-01",
			status: http.StatusUnprocessableEntity, problem: "query.from"},
		{name: "activity fails", method: http.MethodGet, path: "/stats/activity?from=2026-10-01&to=2026-10-31",
			status: http.StatusInternalServerError, calls: []string{"Activity UTC 2026-10-01 2026-10-31"}, err: errBoom},

		{name: "snoozing", method: http.MethodPut, path: trick + "/snooze", status: http.StatusOK, calls: []string{"Snooze " + testTrick}},
		{name: "snoozing what is not there", method: http.MethodPut, path: trick + "/snooze", status: http.StatusNotFound,
			calls: []string{"Snooze " + testTrick}, err: service.ErrNotFound},
		{name: "unsnoozing", method: http.MethodDelete, path: trick + "/snooze", status: http.StatusNoContent,
			calls: []string{"Unsnooze " + testTrick}},
		{name: "a trick's stats", method: http.MethodGet, path: trick + "/stats", status: http.StatusOK, calls: []string{"TrickStats " + testTrick}},
		{name: "a stats id that is not a uuid", method: http.MethodGet, path: "/tricks/up-next/stats", status: http.StatusUnprocessableEntity, problem: "path.id"},

		{name: "tricks matching practice", method: http.MethodPost, path: "/stats/trick-matches",
			body:   service.PracticeFilter{Practiced: &service.PracticedFilter{Mode: "never"}},
			status: http.StatusOK, calls: []string{"MatchTricksByPractice"}},
		{name: "practice matching signed out", method: http.MethodPost, path: "/stats/trick-matches",
			body: service.PracticeFilter{}, noAuth: true, status: http.StatusUnauthorized},
		{name: "an invalid practice range", method: http.MethodPost, path: "/stats/trick-matches",
			body:   service.PracticeFilter{Practiced: &service.PracticedFilter{Mode: "during"}},
			status: http.StatusUnprocessableEntity, calls: []string{"MatchTricksByPractice"}, err: service.ErrInvalidPracticeFilter},

		{name: "the least recent", method: http.MethodGet, path: "/tricks/least-recent",
			status: http.StatusOK, calls: []string{"LeastRecentlyPracticed 5 snoozed-out=false constrained=false"}},
		{name: "the least recent, snoozed left out", method: http.MethodGet, path: "/tricks/least-recent?limit=20&excludeSnoozed=true",
			status: http.StatusOK, calls: []string{"LeastRecentlyPracticed 20 snoozed-out=true constrained=false"}},
		{name: "the least recent in a session", method: http.MethodGet, path: "/tricks/least-recent?sessionId=" + testLog,
			status: http.StatusOK, calls: []string{"Constraints " + testLog, "LeastRecentlyPracticed 5 snoozed-out=false constrained=true"}},
		{name: "the least recent in a session that is not there", method: http.MethodGet, path: "/tricks/least-recent?sessionId=" + testLog,
			status: http.StatusNotFound, calls: []string{"Constraints " + testLog}, err: service.ErrNotFound},
		{name: "a limit of none", method: http.MethodGet, path: "/tricks/least-recent?limit=0", status: http.StatusUnprocessableEntity, problem: "query.limit"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &statsFakes{err: tc.err}
			tc.run(t, newStatsAPI(t, f))
			assert.Equal(t, tc.calls, f.calls)
		})
	}
}

// TestActivityAnswer checks the activity route's body: the days, the
// streak, and only the goals achieved within the range, by the day they
// were in the user's time zone.
func TestActivityAnswer(t *testing.T) {
	at := func(day int) time.Time { return time.Date(2026, 10, day, 23, 30, 0, 0, time.UTC) }
	goal := func(id string) service.GoalView {
		return service.GoalView{ID: mustID(id), TrickID: mustID(testTrick)}
	}
	f := &statsFakes{achieved: []service.GoalAchievement{
		{Goal: goal(testGoal), At: at(20)},
		{Goal: goal(testList), At: at(10)},
		{Goal: goal(testLog), At: time.Date(2026, 9, 30, 12, 0, 0, 0, time.UTC)}, // before the range
	}}
	resp := newStatsAPI(t, f).Get("/stats/activity?from=2026-10-01&to=2026-10-31&tz=Europe/Zurich", testSession)
	require.Equal(t, http.StatusOK, resp.Code, "body: %s", resp.Body.String())
	body := decodeBody[map[string]any](t, resp)
	assert.Equal(t, map[string]any{"current": 3.0, "longest": 5.0, "practicedToday": true}, body["streak"])
	assert.Len(t, body["days"], 1)
	achievements := body["achievements"].([]any)
	require.Len(t, achievements, 2, "body: %s", resp.Body.String())
	// Oldest first, and a late evening in UTC is already the next day in Zurich.
	first, second := achievements[0].(map[string]any), achievements[1].(map[string]any)
	assert.Equal(t, "2026-10-11", first["date"])
	assert.Equal(t, "2026-10-21", second["date"])
	assert.Equal(t, testList, first["goal"].(map[string]any)["id"])
}

// TestPatternStats covers the record over every trick for a trick's
// pattern: what it answers when the trick has no siteswap, no other
// trick for the pattern, and others.
func TestPatternStats(t *testing.T) {
	trick := dbgen.Trick{ID: mustID(testTrick)}
	other := dbgen.Trick{ID: mustID(testList), OwnerID: testUser}
	for _, tc := range []struct {
		name        string
		samePattern []dbgen.Trick
		tricks      int
		calls       []string
	}{
		{"no other trick", []dbgen.Trick{trick}, 0, []string{"GetReadable " + testTrick}},
		{"another trick", []dbgen.Trick{trick, other}, 2, []string{"GetReadable " + testTrick, "CombinedStats 2"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &statsFakes{samePattern: tc.samePattern}
			resp := newStatsAPI(t, f).Get("/tricks/"+testTrick+"/pattern", testSession)
			require.Equal(t, http.StatusOK, resp.Code, "body: %s", resp.Body.String())
			body := decodeBody[map[string]any](t, resp)
			assert.Equal(t, "531", body["pattern"])
			assert.Len(t, body["tricks"], tc.tricks-min(tc.tricks, 1))
			assert.Equal(t, tc.calls, f.calls)
		})
	}

	t.Run("a trick that is not readable", func(t *testing.T) {
		resp := newStatsAPI(t, &statsFakes{err: service.ErrNotFound}).Get("/tricks/"+testTrick+"/pattern", testSession)
		assert.Equal(t, http.StatusNotFound, resp.Code)
	})
}
