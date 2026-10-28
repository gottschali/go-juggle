package web

import (
	"context"
	"time"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

type goalBody struct {
	ID             string        `json:"id"`
	TrickID        string        `json:"trickId"`
	Trick          goalTrickBody `json:"trick"`
	Metric         *string       `json:"metric" enum:"catches,duration" doc:"A stat goal's metric; null for a custom goal"`
	Stat           *string       `json:"stat" enum:"best,mean,total" doc:"Null for a custom goal"`
	Comparator     *string       `json:"comparator" enum:"gte,lte" doc:"Null for a custom goal"`
	Target         *float64      `json:"target" doc:"Null for a custom goal"`
	Description    *string       `json:"description" doc:"A custom goal's text, ticked off by hand; null for a stat goal"`
	WindowSessions *int32        `json:"windowSessions"`
	Deadline       *string       `json:"deadline"`
	AchievedAt     *string       `json:"achievedAt" doc:"When the goal was ticked off by hand, null when it never was"`
	AchievedOn     *string       `json:"achievedOn,omitempty" doc:"When the goal was achieved: the tick, or for a stat goal the log from which on its logs have met it. Only sent by GET /goals, and null while the goal is open"`
	Side           *string       `json:"side" enum:"left,right" doc:"The hand whose logs the goal counts, null for every log"`
	ListID         *string       `json:"listId" doc:"The list this goal belongs to, null when it stands on its trick alone"`
	Milestone      bool          `json:"milestone" doc:"A goal that matters much more than the others; a user has at most 5 open ones"`
	Current        *float64      `json:"current" doc:"The goal's stat over all of the user's logs, null before any log"`
	Estimated      bool          `json:"estimated" doc:"The current value was read through the catches/time conversion: logs in the other metric, converted at the trick's rate, so the figure is an estimate (#203)"`
	Progress       float64       `json:"progress" doc:"How close the goal is, from 0 to 1 (1 once achieved)"`
	Achieved       bool          `json:"achieved" doc:"Marked achieved, or the current value meets the target"`
	CreatedAt      string        `json:"createdAt"`
	UpdatedAt      string        `json:"updatedAt"`
}

// goalTrickBody names a goal's trick, so goal lists needn't fetch every
// trick to label them.
type goalTrickBody struct {
	Name     *string `json:"name"`
	Siteswap *string `json:"siteswap"`
}

func toGoalBody(g service.GoalView, trick service.TrickView) goalBody {
	var metric, stat, comparator *string
	if g.Metric.Valid {
		m, st, c := string(g.Metric.Metric), string(g.Stat.GoalStat), string(g.Comparator.Comparator)
		metric, stat, comparator = &m, &st, &c
	}
	var siteswap *string
	if trick.Siteswap != "" {
		siteswap = &trick.Siteswap
	}
	return goalBody{
		ID:             pgUUID(g.ID),
		TrickID:        pgUUID(g.TrickID),
		Trick:          goalTrickBody{Name: pgText(trick.Name), Siteswap: siteswap},
		Metric:         metric,
		Stat:           stat,
		Comparator:     comparator,
		Target:         pgNumeric(g.Target),
		Description:    pgText(g.Description),
		WindowSessions: pgInt4Optional(g.WindowSessions),
		Deadline:       pgTimeOptional(g.Deadline),
		AchievedAt:     pgTimeOptional(g.AchievedAt),
		Side:           handSideOptional(g.Side),
		ListID:         pgUUIDOptional(g.TrickListID),
		Milestone:      g.Milestone,
		Current:        g.Current,
		Estimated:      g.Estimated,
		Progress:       g.Progress,
		Achieved:       g.Achieved,
		CreatedAt:      pgTime(g.CreatedAt),
		UpdatedAt:      pgTime(g.UpdatedAt),
	}
}

// goalBodies renders goals with their progress and trick names.
func goalBodies(ctx context.Context, tricks *service.TrickService, list []service.GoalView) ([]goalBody, error) {
	ids := make([]pgtype.UUID, len(list))
	for i, g := range list {
		ids[i] = g.TrickID
	}
	views, err := tricks.ViewsByID(ctx, ids)
	if err != nil {
		return nil, huma.Error500InternalServerError("failed to load goals", err)
	}
	body := make([]goalBody, len(list))
	for i, g := range list {
		body[i] = toGoalBody(g, views[g.TrickID])
	}
	return body, nil
}

// respondGoals renders goals for user with their progress.
func respondGoals(ctx context.Context, goals *service.GoalService, tricks *service.TrickService, user pgtype.UUID, list []dbgen.Goal) ([]goalBody, error) {
	withProgress, err := goals.WithProgress(ctx, user, list)
	if err != nil {
		return nil, huma.Error500InternalServerError("failed to load goal progress", err)
	}
	return goalBodies(ctx, tricks, withProgress)
}

func registerGoalRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	tricks := service.NewTrickService(deps.Queries, deps.DB)
	goals := service.NewGoalService(deps.Queries)
	lists := service.NewListService(deps.Queries, deps.DB)

	respondGoal := func(ctx context.Context, user pgtype.UUID, goal dbgen.Goal) (*struct{ Body goalBody }, error) {
		body, err := respondGoals(ctx, goals, tricks, user, []dbgen.Goal{goal})
		if err != nil {
			return nil, err
		}
		return &struct{ Body goalBody }{Body: body[0]}, nil
	}

	huma.Post(api, "/goals", func(ctx context.Context, input *struct {
		Body struct {
			ID             string   `json:"id" doc:"Client-generated UUIDv7"`
			TrickID        string   `json:"trickId"`
			Metric         string   `json:"metric,omitempty" enum:"catches,duration" doc:"A stat goal's metric, with stat, comparator and target; omit all four for a custom goal"`
			Stat           string   `json:"stat,omitempty" enum:"best,mean,total"`
			Comparator     string   `json:"comparator,omitempty" enum:"gte,lte"`
			Target         *float64 `json:"target,omitempty"`
			Description    *string  `json:"description,omitempty" maxLength:"200" doc:"Instead of a stat target: a custom goal's text, which only the user ticks off"`
			WindowSessions *int32   `json:"windowSessions,omitempty"`
			Deadline       *string  `json:"deadline,omitempty" format:"date-time"`
			Side           string   `json:"side,omitempty" enum:"left,right" doc:"Count only the logs on this hand"`
			ListID         string   `json:"listId,omitempty" doc:"A list of the user's the goal belongs to; its trick joins the list"`
		}
	}) (*struct{ Body goalBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseNewUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		trickID, err := parseUUID(input.Body.TrickID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if _, err := tricks.GetReadable(ctx, user.ID, trickID); err != nil {
			return nil, serviceErrStatus(err)
		}
		deadline, err := parseOptionalTime(input.Body.Deadline)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		params := service.CreateGoalParams{
			ID:             id,
			TrickID:        trickID,
			Description:    input.Body.Description,
			WindowSessions: input.Body.WindowSessions,
			Deadline:       deadline,
			Side:           handSide(input.Body.Side),
		}
		if input.Body.ListID != "" {
			if params.TrickListID, err = parseUUID(input.Body.ListID); err != nil {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
		}
		if input.Body.Metric != "" || input.Body.Target != nil {
			if input.Body.Metric == "" || input.Body.Stat == "" || input.Body.Comparator == "" || input.Body.Target == nil {
				return nil, huma.Error422UnprocessableEntity("a stat goal needs a metric, stat, comparator and target")
			}
			params.Target = &service.GoalTarget{
				Metric:     dbgen.Metric(input.Body.Metric),
				Stat:       dbgen.GoalStat(input.Body.Stat),
				Comparator: dbgen.Comparator(input.Body.Comparator),
				Target:     *input.Body.Target,
			}
		}
		if params.TrickListID.Valid {
			// The list has to be the user's, and the trick an item of it:
			// AddGoal checks both and appends the item.
			goal, err := goals.Create(ctx, user.ID, service.CreateGoalParams{
				ID: params.ID, TrickID: params.TrickID, Target: params.Target, Description: params.Description,
				WindowSessions: params.WindowSessions, Deadline: params.Deadline, Side: params.Side,
			})
			if err != nil {
				return nil, serviceErrStatus(err)
			}
			if err := lists.AddGoal(ctx, user.ID, params.TrickListID, goal.ID); err != nil {
				return nil, serviceErrStatus(err)
			}
			return respondGoal(ctx, user.ID, goal)
		}
		goal, err := goals.Create(ctx, user.ID, params)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respondGoal(ctx, user.ID, goal)
	}, requireAuth(api, auth))

	batches := service.NewGoalBatchService(deps.Queries, deps.DB)
	huma.Post(api, "/goals/batch", func(ctx context.Context, input *struct {
		Body struct {
			Metric           string `json:"metric,omitempty" enum:"catches,duration" doc:"The stat goals' metric, with stat and comparator; omit all three for custom goals"`
			Stat             string `json:"stat,omitempty" enum:"best,mean,total"`
			Comparator       string `json:"comparator,omitempty" enum:"gte,lte"`
			ListID           string `json:"listId,omitempty" doc:"A list of the user's to put every goal on; the tricks join the list"`
			ReplaceListGoals bool   `json:"replaceListGoals,omitempty" doc:"Take every other goal off the list (they stay on their tricks)"`
			Items            []struct {
				ID          string  `json:"id" doc:"Client-generated UUIDv7, used if the goal is created"`
				TrickID     string  `json:"trickId,omitempty" doc:"The trick the goal is on"`
				Siteswap    string  `json:"siteswap,omitempty" doc:"Instead of trickId: the user's trick for this siteswap (or a rotation of it), created if they have none"`
				Target      float64 `json:"target,omitempty" doc:"A stat goal's target"`
				Description string  `json:"description,omitempty" maxLength:"200" doc:"A custom goal's text"`
			} `json:"items" minItems:"1" maxItems:"1000"`
		}
	}) (*struct{ Body []goalBody }, error) {
		user, _ := UserFromContext(ctx)
		params := service.GoalBatchParams{
			Metric:           dbgen.Metric(input.Body.Metric),
			Stat:             dbgen.GoalStat(input.Body.Stat),
			Comparator:       dbgen.Comparator(input.Body.Comparator),
			Items:            make([]service.GoalBatchItem, len(input.Body.Items)),
			ReplaceListGoals: input.Body.ReplaceListGoals,
		}
		var err error
		if input.Body.ListID != "" {
			if params.ListID, err = parseUUID(input.Body.ListID); err != nil {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
		}
		for i, item := range input.Body.Items {
			params.Items[i] = service.GoalBatchItem{Siteswap: item.Siteswap, Target: item.Target, Description: item.Description}
			if params.Items[i].ID, err = parseUUID(item.ID); err != nil {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
			if item.TrickID != "" {
				if params.Items[i].TrickID, err = parseUUID(item.TrickID); err != nil {
					return nil, huma.Error422UnprocessableEntity(err.Error())
				}
			}
		}
		set, err := batches.Set(ctx, user.ID, params)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body, err := respondGoals(ctx, goals, tricks, user.ID, set)
		if err != nil {
			return nil, err
		}
		return &struct{ Body []goalBody }{Body: body}, nil
	}, requireAuth(api, auth))

	huma.Get(api, "/goals", func(ctx context.Context, input *struct {
		TrickID string `query:"trickId"`
	}) (*struct{ Body []goalBody }, error) {
		user, _ := UserFromContext(ctx)
		var list []dbgen.Goal
		var err error
		if input.TrickID != "" {
			trickID, parseErr := parseUUID(input.TrickID)
			if parseErr != nil {
				return nil, huma.Error422UnprocessableEntity(parseErr.Error())
			}
			list, err = goals.ListByTrick(ctx, user.ID, trickID)
		} else {
			list, err = goals.ListByUser(ctx, user.ID)
		}
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to list goals", err)
		}
		body, err := respondGoals(ctx, goals, tricks, user.ID, list)
		if err != nil {
			return nil, err
		}
		// When each one was achieved, so they can be ordered by it. Only
		// here: it replays a trick's logs, which the pages that render a
		// goal beside its trick don't need.
		achieved, err := goals.Achievements(ctx, user.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to load achieved goals", err)
		}
		when := make(map[string]string, len(achieved))
		for _, a := range achieved {
			when[pgUUID(a.Goal.ID)] = a.At.UTC().Format(time.RFC3339)
		}
		for i := range body {
			if at, ok := when[body[i].ID]; ok {
				body[i].AchievedOn = &at
			}
		}
		return &struct{ Body []goalBody }{Body: body}, nil
	}, requireAuth(api, auth))

	huma.Patch(api, "/goals/{id}", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			Stat           string  `json:"stat,omitempty" enum:"best,mean,total" doc:"A stat goal's new stat, comparator and target"`
			Comparator     string  `json:"comparator,omitempty" enum:"gte,lte"`
			Target         float64 `json:"target,omitempty"`
			Description    *string `json:"description,omitempty" maxLength:"200" doc:"A custom goal's new text"`
			WindowSessions *int32  `json:"windowSessions,omitempty"`
			Deadline       *string `json:"deadline,omitempty" format:"date-time"`
			Milestone      *bool   `json:"milestone,omitempty" doc:"Make the goal a milestone, or a plain goal again; omitted leaves it. Refused with 409 while the user has 5 milestones not yet achieved"`
		}
	}) (*struct{ Body goalBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		deadline, err := parseOptionalTime(input.Body.Deadline)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		goal, err := goals.Update(ctx, user.ID, id, service.UpdateGoalParams{
			Stat:           dbgen.GoalStat(input.Body.Stat),
			Comparator:     dbgen.Comparator(input.Body.Comparator),
			Target:         input.Body.Target,
			Description:    input.Body.Description,
			WindowSessions: input.Body.WindowSessions,
			Deadline:       deadline,
			Milestone:      input.Body.Milestone,
		})
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respondGoal(ctx, user.ID, goal)
	}, requireAuth(api, auth))

	huma.Post(api, "/goals/{id}/achieve", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body *struct {
			AchievedAt *string `json:"achievedAt,omitempty" format:"date-time" doc:"When it was achieved, if not just now"`
		}
	}) (*struct{ Body goalBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		at := time.Now()
		if input.Body != nil && input.Body.AchievedAt != nil {
			if at, err = time.Parse(time.RFC3339, *input.Body.AchievedAt); err != nil {
				return nil, huma.Error422UnprocessableEntity("invalid achievedAt", err)
			}
		}
		goal, err := goals.MarkAchieved(ctx, user.ID, id, at)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respondGoal(ctx, user.ID, goal)
	}, requireAuth(api, auth))

	// Takes back a tick, e.g. a custom goal ticked off by mistake.
	huma.Delete(api, "/goals/{id}/achieve", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body goalBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		goal, err := goals.UnmarkAchieved(ctx, user.ID, id)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respondGoal(ctx, user.ID, goal)
	}, requireAuth(api, auth))

	huma.Delete(api, "/goals/{id}", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := goals.Delete(ctx, user.ID, id); err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))
}
