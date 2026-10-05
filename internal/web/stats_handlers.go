package web

import (
	"context"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
)

type metricStatsBody struct {
	Metric          string   `json:"metric"`
	TotalAttempts   int64    `json:"totalAttempts"`
	TotalValue      *float64 `json:"totalValue" doc:"Cumulative sum of logged values (e.g. total catches); nil when no log recorded a value"`
	Best            *float64 `json:"best"`
	Mean            *float64 `json:"mean"`
	LongestRun      *float64 `json:"longestRun"`
	LastPracticedAt *string  `json:"lastPracticedAt"`
}

func toMetricStatsBody(m service.MetricStats) metricStatsBody {
	return metricStatsBody{
		Metric:          string(m.Metric),
		TotalAttempts:   m.TotalAttempts,
		TotalValue:      m.TotalValue,
		Best:            m.Best,
		Mean:            m.Mean,
		LongestRun:      m.LongestRun,
		LastPracticedAt: pgTimeOptional(m.LastPracticedAt),
	}
}

type statsSummaryBody struct {
	TotalLogs        int64 `json:"totalLogs" doc:"Practice log entries"`
	TotalAttempts    int64 `json:"totalAttempts" doc:"Attempts across all entries (a summary entry counts its attempts)"`
	TricksPracticed  int64 `json:"tricksPracticed" doc:"Distinct tricks with at least one log"`
	SessionsWithLogs int64 `json:"sessionsWithLogs" doc:"Practice sessions with at least one log"`
}

type suggestedTrickBody struct {
	Trick           trickBody `json:"trick"`
	LastPracticedAt *string   `json:"lastPracticedAt"`
}

func registerStatsRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	tricks := service.NewTrickService(deps.Queries, deps.DB)
	stats := service.NewStatsService(deps.Queries)

	// Profile-level totals across all of the user's practice.
	huma.Get(api, "/stats/summary", func(ctx context.Context, _ *struct{}) (*struct{ Body statsSummaryBody }, error) {
		user, _ := UserFromContext(ctx)
		row, err := stats.GlobalStats(ctx, user.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to load stats", err)
		}
		return &struct{ Body statsSummaryBody }{Body: statsSummaryBody{
			TotalLogs:        row.TotalLogs,
			TotalAttempts:    row.TotalAttempts,
			TricksPracticed:  row.TricksPracticed,
			SessionsWithLogs: row.SessionsWithLogs,
		}}, nil
	}, requireAuth(api, auth))

	huma.Get(api, "/tricks/{id}/stats", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body []metricStatsBody }, error) {
		user, _ := UserFromContext(ctx)
		trickID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if _, err := tricks.GetReadable(ctx, user.ID, trickID); err != nil {
			return nil, serviceErrStatus(err)
		}
		rows, err := stats.TrickStats(ctx, user.ID, trickID)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to load trick stats", err)
		}
		body := make([]metricStatsBody, len(rows))
		for i, r := range rows {
			body[i] = toMetricStatsBody(r)
		}
		return &struct{ Body []metricStatsBody }{Body: body}, nil
	}, requireAuth(api, auth))

	// Tricks ordered by staleness (never-logged first), for both the
	// "what should I practice" suggestions widget (small limit) and the
	// practice-log trick picker's least-recently-used ordering (large
	// limit, effectively "all tricks").
	huma.Get(api, "/tricks/least-recent", func(ctx context.Context, input *struct {
		Limit int32 `query:"limit" default:"5" minimum:"1" maximum:"500"`
	}) (*struct{ Body []suggestedTrickBody }, error) {
		user, _ := UserFromContext(ctx)
		rows, err := stats.LeastRecentlyPracticed(ctx, user.ID, input.Limit)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to load practice suggestions", err)
		}
		list := make([]dbgen.Trick, len(rows))
		for i, r := range rows {
			list[i] = r.Trick
		}
		views, err := tricks.Views(ctx, list)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to load practice suggestions", err)
		}
		body := make([]suggestedTrickBody, len(rows))
		for i, r := range rows {
			body[i] = suggestedTrickBody{
				Trick:           toTrickBody(views[i], user.ID),
				LastPracticedAt: pgTimeOptional(r.LastPracticedAt),
			}
		}
		return &struct{ Body []suggestedTrickBody }{Body: body}, nil
	}, requireAuth(api, auth))
}
