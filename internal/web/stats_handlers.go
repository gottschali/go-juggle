package web

import (
	"context"
	"errors"
	"net/http"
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
	Prop            *string  `json:"prop" enum:"balls,clubs,rings,diabolo,poi,hoop,bounce,plates,other" doc:"The prop the logs count as; null for the logs that count as none, and for the record across a pattern"`
	Metric          string   `json:"metric" enum:"catches,duration" doc:"What the rollup measures"`
	TotalAttempts   int64    `json:"totalAttempts"`
	TotalValue      *float64 `json:"totalValue" doc:"Cumulative sum of logged values (e.g. total catches); nil when no log recorded a value"`
	Best            *float64 `json:"best"`
	BestAt          Time     `json:"bestAt" nullable:"true" doc:"When the best was first set"`
	Mean            *float64 `json:"mean"`
	RecentMedian    *float64 `json:"recentMedian" doc:"The median attempt of the last ten logs: the current level, steady against a fluke; nil for the record across a pattern"`
	LongestRun      *float64 `json:"longestRun"`
	LastPracticedAt Time     `json:"lastPracticedAt" nullable:"true"`
}

func toMetricStatsBody(m service.MetricStats) metricStatsBody {
	return metricStatsBody{
		Prop:            propKindOptional(m.Prop),
		Metric:          string(m.Metric),
		TotalAttempts:   m.TotalAttempts,
		TotalValue:      m.TotalValue,
		Best:            m.Best,
		BestAt:          Time(m.BestAt),
		Mean:            m.Mean,
		RecentMedian:    m.RecentMedian,
		LongestRun:      m.LongestRun,
		LastPracticedAt: Time(m.LastPracticedAt),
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
	Stats      []metricStatsBody `json:"stats" nullable:"false" doc:"One per prop and metric, over every trick for the pattern"`
	TrickCount int               `json:"trickCount" doc:"How many tricks the record covers, this one included"`
}

type suggestedTrickBody struct {
	Trick              trickBody `json:"trick"`
	LastPracticedAt    Time      `json:"lastPracticedAt" nullable:"true"`
	RecentPracticeDays int32     `json:"recentPracticeDays,omitempty" doc:"Distinct UTC days the trick was practiced in the last three months"`
}

// snoozeBody is when a snoozed trick comes back.
type snoozeBody struct {
	Until Time `json:"until" doc:"When the trick comes back into the suggestions"`
}

// statsTricks is what the stats routes need of service.TrickService.
type statsTricks interface {
	trickViewer
	trickViews
	service.ConstraintKeeper
	View(ctx context.Context, trick dbgen.Trick) (service.TrickView, error)
	GetReadable(ctx context.Context, user, id pgtype.UUID) (dbgen.Trick, error)
	SamePattern(ctx context.Context, owner pgtype.UUID, notation string) ([]dbgen.Trick, error)
}

// statsGoals is what the activity route needs of service.GoalService.
type statsGoals interface {
	Achievements(ctx context.Context, owner pgtype.UUID) ([]service.GoalAchievement, error)
}

// statsService is what the stats routes need of service.StatsService.
type statsService interface {
	MatchTricksByPractice(ctx context.Context, owner pgtype.UUID, filter service.PracticeFilter) ([]pgtype.UUID, error)
	GlobalStats(ctx context.Context, owner pgtype.UUID) (dbgen.GlobalStatsRow, error)
	Activity(ctx context.Context, owner pgtype.UUID, loc *time.Location, from, to time.Time) ([]service.DayActivity, error)
	Streak(ctx context.Context, owner pgtype.UUID, loc *time.Location, now time.Time) (service.Streak, error)
	Snooze(ctx context.Context, owner, trickID pgtype.UUID) (time.Time, error)
	Unsnooze(ctx context.Context, owner, trickID pgtype.UUID) error
	TrickStats(ctx context.Context, owner, trickID pgtype.UUID) ([]service.MetricStats, error)
	CombinedStats(ctx context.Context, owner pgtype.UUID, trickIDs []pgtype.UUID) ([]service.MetricStats, error)
	LeastRecentlyPracticedConstrained(ctx context.Context, tricks service.ConstraintKeeper, owner pgtype.UUID, limit int32, excludeSnoozed bool, c *service.TrickConstraints) ([]dbgen.LeastRecentlyPracticedTricksRow, error)
}

func registerStatsRoutes(api huma.API, stats statsService, tricks statsTricks, sessions sessionConstrainer, goals statsGoals, auth authenticator) {
	api = tagged(api, "Stats")

	// Profile-level totals across all of the user's practice.
	huma.Register(api, huma.Operation{
		OperationID: "get-stats-summary",
		Method:      http.MethodGet,
		Path:        "/stats/summary",
		Summary:     "Get totals across all of the user's practice",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*output[statsSummaryBody], error) {
		return render(func(row dbgen.GlobalStatsRow) statsSummaryBody {
			return statsSummaryBody{
				TotalLogs:        row.TotalLogs,
				TotalAttempts:    row.TotalAttempts,
				TricksPracticed:  row.TricksPracticed,
				SessionsWithLogs: row.SessionsWithLogs,
			}
		})(stats.GlobalStats(ctx, currentUser(ctx).ID))
	})

	// Practice per local day, for the profile's activity calendar, plus
	// the current streak.
	huma.Register(api, huma.Operation{
		OperationID: "get-activity",
		Method:      http.MethodGet,
		Path:        "/stats/activity",
		Summary:     "Get practice per day, the streak, and the goals achieved",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		From string `query:"from" required:"true" format:"date" doc:"First day, YYYY-MM-DD"`
		To   string `query:"to" required:"true" format:"date" doc:"Last day, YYYY-MM-DD"`
		TZ   string `query:"tz" default:"UTC" doc:"IANA time zone the days are counted in, e.g. Europe/Zurich"`
	}) (*output[activityBody], error) {
		user := currentUser(ctx)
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
			return nil, serviceErrStatus(err)
		}
		streak, err := stats.Streak(ctx, user.ID, loc, time.Now())
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := activityBody{
			Days: mapAll(days, func(d service.DayActivity) dayActivityBody {
				return dayActivityBody{Date: d.Date, Logs: d.Logs, Sessions: d.Sessions, Seconds: d.Seconds}
			}),
			Streak: streakBody{Current: streak.Current, Longest: streak.Longest, PracticedToday: streak.PracticedToday},
		}
		achievements, err := goals.Achievements(ctx, user.ID)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		slices.SortFunc(achievements, func(a, b service.GoalAchievement) int { return a.At.Compare(b.At) })
		var inRange []service.GoalAchievement
		for _, a := range achievements {
			if date := a.At.In(loc).Format(time.DateOnly); date >= input.From && date <= input.To {
				inRange = append(inRange, a)
			}
		}
		goalList, err := goalBodies(ctx, tricks, mapAll(inRange, func(a service.GoalAchievement) service.GoalView { return a.Goal }))
		if err != nil {
			return nil, err
		}
		body.Achievements = make([]achievedGoalBody, len(inRange))
		for i, a := range inRange {
			body.Achievements[i] = achievedGoalBody{Date: a.At.In(loc).Format(time.DateOnly), Goal: goalList[i]}
		}
		return respond(body), nil
	})

	// Hides a trick from the practice suggestions for the user's snooze
	// length (a setting).
	huma.Register(api, huma.Operation{
		OperationID: "snooze-trick",
		Method:      http.MethodPut,
		Path:        "/tricks/{id}/snooze",
		Summary:     "Hide a trick from the practice suggestions for a while",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[snoozeBody], error) {
		return render(func(until time.Time) snoozeBody {
			return snoozeBody{Until: timeOf(until)}
		})(stats.Snooze(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "unsnooze-trick",
		Method:      http.MethodDelete,
		Path:        "/tricks/{id}/snooze",
		Summary:     "Bring a snoozed trick back into the suggestions",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*struct{}, error) {
		return done(stats.Unsnooze(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "match-tricks-by-practice",
		Method:      http.MethodPost,
		Path:        "/stats/trick-matches",
		Summary:     "Find the user's tricks matching personal records and practice dates",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Body service.PracticeFilter
	}) (*output[[]ID], error) {
		ids, err := stats.MatchTricksByPractice(ctx, currentUser(ctx).ID, input.Body)
		if errors.Is(err, service.ErrInvalidPracticeFilter) {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		return renderAll(func(id pgtype.UUID) ID { return ID(id) })(ids, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "get-trick-stats",
		Method:      http.MethodGet,
		Path:        "/tricks/{id}/stats",
		Summary:     "Get the user's stats for a trick, per metric",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[[]metricStatsBody], error) {
		return renderAll(toMetricStatsBody)(stats.TrickStats(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	// The user's other tricks for the same pattern, and the record over
	// all of them together: 1663 and 6631 are the same throw sequence, so
	// what you managed on one says something about the other.
	huma.Register(api, huma.Operation{
		OperationID: "get-trick-pattern-stats",
		Method:      http.MethodGet,
		Path:        "/tricks/{id}/pattern",
		Summary:     "Get the record over every trick for a trick's pattern",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[patternStatsBody], error) {
		user := currentUser(ctx)
		trickID := input.ID.UUID()
		trick, err := tricks.GetReadable(ctx, user.ID, trickID)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		view, err := tricks.View(ctx, trick)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := patternStatsBody{Pattern: view.Siteswap, Tricks: []trickBody{}, Stats: []metricStatsBody{}}
		if view.Siteswap == "" {
			return respond(body), nil
		}
		same, err := tricks.SamePattern(ctx, user.ID, view.Siteswap)
		if err != nil {
			return nil, serviceErrStatus(err)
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
			return respond(body), nil
		}
		if body.Tricks, err = trickBodies(ctx, tricks, user.ID, others); err != nil {
			return nil, err
		}
		rows, err := stats.CombinedStats(ctx, user.ID, ids)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body.Stats = mapAll(rows, toMetricStatsBody)
		body.TrickCount = len(ids)
		return respond(body), nil
	})

	// Tricks ordered by staleness (never-logged first), for both the
	// "what should I practice" suggestions widget (small limit) and the
	// practice-log trick picker's least-recently-used ordering (large
	// limit, effectively "all tricks").
	huma.Register(api, huma.Operation{
		OperationID: "list-least-recent-tricks",
		Method:      http.MethodGet,
		Path:        "/tricks/least-recent",
		Summary:     "List tricks by how long ago they were practiced",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Limit          int32 `query:"limit" default:"5" minimum:"1" maximum:"500"`
		ExcludeSnoozed bool  `query:"excludeSnoozed" doc:"Leave out tricks the user snoozed in their suggestions"`
		SessionID      ID    `query:"sessionId" doc:"Keep to this practice session's training constraints, if it has any"`
	}) (*output[[]suggestedTrickBody], error) {
		user := currentUser(ctx)
		constraints, err := sessionConstraints(ctx, sessions, user.ID, input.SessionID)
		if err != nil {
			return nil, err
		}
		rows, err := stats.LeastRecentlyPracticedConstrained(ctx, tricks, user.ID, input.Limit, input.ExcludeSnoozed, constraints)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		views, err := tricks.Views(ctx, mapAll(rows, func(r dbgen.LeastRecentlyPracticedTricksRow) dbgen.Trick { return r.Trick }))
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := make([]suggestedTrickBody, len(rows))
		for i, r := range rows {
			body[i] = suggestedTrickBody{
				Trick:              toTrickBody(views[i], user.ID),
				LastPracticedAt:    Time(r.LastPracticedAt),
				RecentPracticeDays: r.RecentPracticeDays,
			}
		}
		return respond(body), nil
	})
}
