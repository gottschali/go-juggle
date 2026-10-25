package web

import (
	"context"
	"slices"
	"time"

	// The server image has no system zone database; activity days are
	// counted in the user's zone.
	_ "time/tzdata"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

type metricStatsBody struct {
	Metric          string   `json:"metric" enum:"catches,duration" doc:"What the rollup measures"`
	TotalAttempts   int64    `json:"totalAttempts"`
	TotalValue      *float64 `json:"totalValue" doc:"Cumulative sum of logged values (e.g. total catches); nil when no log recorded a value"`
	Best            *float64 `json:"best"`
	BestAt          *string  `json:"bestAt" doc:"When the best was first set"`
	Mean            *float64 `json:"mean"`
	RecentMedian    *float64 `json:"recentMedian" doc:"The median attempt of the last ten logs: the current level, steady against a fluke; nil for the record across a pattern"`
	LongestRun      *float64 `json:"longestRun"`
	LastPracticedAt *string  `json:"lastPracticedAt"`
}

func toMetricStatsBody(m service.MetricStats) metricStatsBody {
	return metricStatsBody{
		Metric:          string(m.Metric),
		TotalAttempts:   m.TotalAttempts,
		TotalValue:      m.TotalValue,
		Best:            m.Best,
		BestAt:          pgTimeOptional(m.BestAt),
		Mean:            m.Mean,
		RecentMedian:    m.RecentMedian,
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

type dayActivityBody struct {
	Date     string  `json:"date" doc:"Local date, YYYY-MM-DD"`
	Logs     int64   `json:"logs"`
	Sessions int64   `json:"sessions"`
	Seconds  float64 `json:"seconds" doc:"Time practiced: the longer of the day's ended sessions and its logged durations"`
}

type streakBody struct {
	Current        int  `json:"current" doc:"Consecutive practice days up to today, or up to yesterday if today has none yet"`
	Longest        int  `json:"longest"`
	PracticedToday bool `json:"practicedToday"`
}

type activityBody struct {
	Days         []dayActivityBody  `json:"days" nullable:"false" doc:"Days with practice only, oldest first"`
	Streak       streakBody         `json:"streak"`
	Achievements []achievedGoalBody `json:"achievements" nullable:"false" doc:"Goals achieved within the range, oldest first"`
}

type achievedGoalBody struct {
	Date string   `json:"date" doc:"Local date the goal was achieved, YYYY-MM-DD"`
	Goal goalBody `json:"goal"`
}

// patternStatsBody is what a trick shares with its rotations: the user's
// other tricks for the same pattern, and the record over all of them,
// this trick included. Empty for a trick without a siteswap, or one with
// no rotations of its own.
type patternStatsBody struct {
	Pattern    string            `json:"pattern" doc:"The canonical rotation the tricks' siteswaps share"`
	Tricks     []trickBody       `json:"tricks" nullable:"false" doc:"The user's other tricks for this pattern"`
	Stats      []metricStatsBody `json:"stats" nullable:"false" doc:"One per metric, over every trick for the pattern"`
	TrickCount int               `json:"trickCount" doc:"How many tricks the record covers, this one included"`
}

type suggestedTrickBody struct {
	Trick           trickBody `json:"trick"`
	LastPracticedAt *string   `json:"lastPracticedAt"`
}

func registerStatsRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	tricks := service.NewTrickService(deps.Queries, deps.DB)
	stats := service.NewStatsService(deps.Queries)
	sessions := service.NewPracticeSessionService(deps.Queries)
	goals := service.NewGoalService(deps.Queries)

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

	// Practice per local day, for the profile's activity calendar, plus
	// the current streak.
	huma.Get(api, "/stats/activity", func(ctx context.Context, input *struct {
		From string `query:"from" required:"true" format:"date" doc:"First day, YYYY-MM-DD"`
		To   string `query:"to" required:"true" format:"date" doc:"Last day, YYYY-MM-DD"`
		TZ   string `query:"tz" default:"UTC" doc:"IANA time zone the days are counted in, e.g. Europe/Zurich"`
	}) (*struct{ Body activityBody }, error) {
		user, _ := UserFromContext(ctx)
		loc, err := time.LoadLocation(input.TZ)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity("unknown time zone " + input.TZ)
		}
		from, errFrom := time.Parse(time.DateOnly, input.From)
		to, errTo := time.Parse(time.DateOnly, input.To)
		if errFrom != nil || errTo != nil || to.Before(from) || to.Sub(from) > 3*366*24*time.Hour {
			return nil, huma.Error422UnprocessableEntity("from and to must be dates, from before to, at most three years apart")
		}
		days, err := stats.Activity(ctx, user.ID, loc, from, to)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to load activity", err)
		}
		streak, err := stats.Streak(ctx, user.ID, loc, time.Now())
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to load streak", err)
		}
		body := activityBody{
			Days:   make([]dayActivityBody, len(days)),
			Streak: streakBody{Current: streak.Current, Longest: streak.Longest, PracticedToday: streak.PracticedToday},
		}
		for i, d := range days {
			body.Days[i] = dayActivityBody{Date: d.Date, Logs: d.Logs, Sessions: d.Sessions, Seconds: d.Seconds}
		}
		achievements, err := goals.Achievements(ctx, user.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to load achieved goals", err)
		}
		slices.SortFunc(achievements, func(a, b service.GoalAchievement) int { return a.At.Compare(b.At) })
		var inRange []service.GoalAchievement
		for _, a := range achievements {
			if date := a.At.In(loc).Format(time.DateOnly); date >= input.From && date <= input.To {
				inRange = append(inRange, a)
			}
		}
		views := make([]service.GoalView, len(inRange))
		for i, a := range inRange {
			views[i] = a.Goal
		}
		goalList, err := goalBodies(ctx, tricks, views)
		if err != nil {
			return nil, err
		}
		body.Achievements = make([]achievedGoalBody, len(inRange))
		for i, a := range inRange {
			body.Achievements[i] = achievedGoalBody{Date: a.At.In(loc).Format(time.DateOnly), Goal: goalList[i]}
		}
		return &struct{ Body activityBody }{Body: body}, nil
	}, requireAuth(api, auth))

	// Hides a trick from the practice suggestions for the user's snooze
	// length (a setting).
	huma.Put(api, "/tricks/{id}/snooze", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct {
		Body struct {
			Until string `json:"until" doc:"When the trick comes back into the suggestions"`
		}
	}, error,
	) {
		user, _ := UserFromContext(ctx)
		trickID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if _, err := tricks.GetReadable(ctx, user.ID, trickID); err != nil {
			return nil, serviceErrStatus(err)
		}
		until, err := stats.Snooze(ctx, user.ID, trickID)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to snooze", err)
		}
		resp := &struct {
			Body struct {
				Until string `json:"until" doc:"When the trick comes back into the suggestions"`
			}
		}{}
		resp.Body.Until = until.UTC().Format(time.RFC3339)
		return resp, nil
	}, requireAuth(api, auth))

	huma.Delete(api, "/tricks/{id}/snooze", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		trickID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := stats.Unsnooze(ctx, user.ID, trickID); err != nil {
			return nil, huma.Error500InternalServerError("failed to unsnooze", err)
		}
		return &struct{}{}, nil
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

	// The user's other tricks for the same pattern, and the record over
	// all of them together: 1663 and 6631 are the same throw sequence, so
	// what you managed on one says something about the other.
	huma.Get(api, "/tricks/{id}/pattern", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body patternStatsBody }, error) {
		user, _ := UserFromContext(ctx)
		trickID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		trick, err := tricks.GetReadable(ctx, user.ID, trickID)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		view, err := tricks.View(ctx, trick)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to load the trick", err)
		}
		body := patternStatsBody{Pattern: service.CanonicalNotation(view.Siteswap), Tricks: []trickBody{}, Stats: []metricStatsBody{}}
		if view.Siteswap == "" {
			return &struct{ Body patternStatsBody }{Body: body}, nil
		}
		same, err := tricks.SamePattern(ctx, user.ID, view.Siteswap)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to look up the pattern's tricks", err)
		}
		ids := []pgtype.UUID{trickID}
		others := make([]dbgen.Trick, 0, len(same))
		for _, t := range same {
			if t.ID == trickID {
				continue
			}
			ids = append(ids, t.ID)
			others = append(others, t)
		}
		if len(others) == 0 {
			return &struct{ Body patternStatsBody }{Body: body}, nil
		}
		if body.Tricks, err = trickBodies(ctx, tricks, user.ID, others); err != nil {
			return nil, err
		}
		rows, err := stats.CombinedStats(ctx, user.ID, ids)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to load the pattern's stats", err)
		}
		body.Stats = make([]metricStatsBody, len(rows))
		for i, r := range rows {
			body.Stats[i] = toMetricStatsBody(r)
		}
		body.TrickCount = len(ids)
		return &struct{ Body patternStatsBody }{Body: body}, nil
	}, requireAuth(api, auth))

	// Tricks ordered by staleness (never-logged first), for both the
	// "what should I practice" suggestions widget (small limit) and the
	// practice-log trick picker's least-recently-used ordering (large
	// limit, effectively "all tricks").
	huma.Get(api, "/tricks/least-recent", func(ctx context.Context, input *struct {
		Limit          int32  `query:"limit" default:"5" minimum:"1" maximum:"500"`
		ExcludeSnoozed bool   `query:"excludeSnoozed" doc:"Leave out tricks the user snoozed in their suggestions"`
		SessionID      string `query:"sessionId" doc:"Keep to this practice session's training constraints, if it has any"`
	}) (*struct{ Body []suggestedTrickBody }, error) {
		user, _ := UserFromContext(ctx)
		constraints, err := sessionConstraints(ctx, sessions, user.ID, input.SessionID)
		if err != nil {
			return nil, err
		}
		rows, err := stats.LeastRecentlyPracticedConstrained(ctx, tricks, user.ID, input.Limit, input.ExcludeSnoozed, constraints)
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
