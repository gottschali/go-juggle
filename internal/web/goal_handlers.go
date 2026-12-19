package web

import (
	"context"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

type goalBody struct {
	ID             ID            `json:"id"`
	TrickID        ID            `json:"trickId"`
	Trick          goalTrickBody `json:"trick"`
	Metric         *string       `json:"metric" enum:"catches,duration" doc:"A stat goal's metric; null for a custom goal"`
	Stat           *string       `json:"stat" enum:"best,mean,total" doc:"A stat goal is met once the stat reaches the target; null for a custom goal"`
	Target         *float64      `json:"target" doc:"Null for a custom goal"`
	Description    *string       `json:"description" doc:"A custom goal's text, ticked off by hand; null for a stat goal"`
	WindowSessions *int32        `json:"windowSessions"`
	Deadline       Time          `json:"deadline" nullable:"true"`
	AchievedAt     Time          `json:"achievedAt" nullable:"true" doc:"When the goal was ticked off by hand, null when it never was"`
	AchievedOn     Time          `json:"achievedOn,omitzero" doc:"When the goal was achieved: the tick, or for a stat goal the log from which on its logs have met it. Only sent by GET /goals, and left out while the goal is open"`
	Side           *string       `json:"side" enum:"left,right,both" doc:"Both requires each hand separately; null counts all logs"`
	Prop           *string       `json:"prop" enum:"balls,clubs,rings,diabolo,poi,hoop,bounce,plates,other" doc:"Only the logs that count as this prop count; null counts all logs"`
	ListID         ID            `json:"listId" nullable:"true" doc:"The list this goal belongs to, null when it stands on its trick alone"`
	Milestone      bool          `json:"milestone" doc:"A goal that matters much more than the others; a user has at most 5 open ones"`
	Current        *float64      `json:"current" doc:"The goal's stat over all of the user's logs, null before any log"`
	Estimated      bool          `json:"estimated" doc:"The current value was read through the catches/time conversion: logs in the other metric, converted at the trick's rate, so the figure is an estimate (#203)"`
	Progress       float64       `json:"progress" doc:"How close the goal is, from 0 to 1 (1 once achieved)"`
	Achieved       bool          `json:"achieved" doc:"Marked achieved, or the current value meets the target"`
	CreatedAt      Time          `json:"createdAt"`
	UpdatedAt      Time          `json:"updatedAt"`
}

// goalTrickBody names a goal's trick, so goal lists needn't fetch every
// trick to label them.
type goalTrickBody struct {
	Name     *string `json:"name"`
	Siteswap *string `json:"siteswap"`
}

func toGoalBody(g service.GoalView, trick service.TrickView) goalBody {
	var metric, stat *string
	if g.Metric.Valid {
		m, st := string(g.Metric.Metric), string(g.Stat.GoalStat)
		metric, stat = &m, &st
	}
	var siteswap *string
	if trick.Siteswap != "" {
		siteswap = &trick.Siteswap
	}
	return goalBody{
		ID:             ID(g.ID),
		TrickID:        ID(g.TrickID),
		Trick:          goalTrickBody{Name: pgText(trick.Name), Siteswap: siteswap},
		Metric:         metric,
		Stat:           stat,
		Target:         pgNumeric(g.Target),
		Description:    pgText(g.Description),
		WindowSessions: pgInt4Optional(g.WindowSessions),
		Deadline:       Time(g.Deadline),
		AchievedAt:     Time(g.AchievedAt),
		Side:           handSideOptional(g.Side),
		Prop:           propKindOptional(g.Prop),
		ListID:         ID(g.TrickListID),
		Milestone:      g.Milestone,
		Current:        g.Current,
		Estimated:      g.Estimated,
		Progress:       g.Progress,
		Achieved:       g.Achieved,
		CreatedAt:      Time(g.CreatedAt),
		UpdatedAt:      Time(g.UpdatedAt),
	}
}

// goalBodies renders goals with their progress and trick names.
func goalBodies(ctx context.Context, tricks trickViewer, list []service.GoalView) ([]goalBody, error) {
	views, err := tricks.ViewsByID(ctx, mapAll(list, func(g service.GoalView) pgtype.UUID { return g.TrickID }))
	if err != nil {
		return nil, serviceErrStatus(err)
	}
	return mapAll(list, func(g service.GoalView) goalBody { return toGoalBody(g, views[g.TrickID]) }), nil
}

// respondGoals renders goals for user with their progress.
func respondGoals(ctx context.Context, goals goalService, tricks trickViewer, user pgtype.UUID, list []dbgen.Goal) ([]goalBody, error) {
	withProgress, err := goals.WithProgress(ctx, user, list)
	if err != nil {
		return nil, serviceErrStatus(err)
	}
	return goalBodies(ctx, tricks, withProgress)
}

// createGoalInput is a stat goal (metric, stat and target) or a custom
// one (none of them).
type createGoalInput struct {
	Body struct {
		ID             NewID      `json:"id"`
		TrickID        ID         `json:"trickId"`
		Metric         string     `json:"metric,omitempty" enum:"catches,duration" doc:"A stat goal's metric, with stat and target; omit all three for a custom goal"`
		Stat           string     `json:"stat,omitempty" enum:"best,mean,total"`
		Target         *float64   `json:"target,omitempty"`
		Description    *string    `json:"description,omitempty" maxLength:"200" doc:"Instead of a stat target: a custom goal's text, which only the user ticks off"`
		WindowSessions *int32     `json:"windowSessions,omitempty"`
		Deadline       *time.Time `json:"deadline,omitempty"`
		Side           string     `json:"side,omitempty" enum:"left,right,both" doc:"Both requires each hand separately; omit to count all logs"`
		Prop           string     `json:"prop,omitempty" enum:"balls,clubs,rings,diabolo,poi,hoop,bounce,plates,other" doc:"Only the logs that count as this prop count; omit to count all logs"`
		ListID         ID         `json:"listId,omitzero" doc:"A list of the user's the goal belongs to; its trick joins the list"`
	}
}

func (in *createGoalInput) Resolve(huma.Context) []error {
	b := in.Body
	if (b.Metric != "" || b.Target != nil) && (b.Metric == "" || b.Stat == "" || b.Target == nil) {
		return []error{&huma.ErrorDetail{Location: "body", Message: "a stat goal needs a metric, stat and target"}}
	}
	return nil
}

// trickViewer is what rendering a trick's name beside a goal needs of
// service.TrickService.
type trickViewer interface {
	ViewsByID(ctx context.Context, ids []pgtype.UUID) (map[pgtype.UUID]service.TrickView, error)
}

// goalService is what the goal routes need of service.GoalService.
type goalService interface {
	Create(ctx context.Context, owner pgtype.UUID, p service.CreateGoalParams) (dbgen.Goal, error)
	WithProgress(ctx context.Context, owner pgtype.UUID, goals []dbgen.Goal) ([]service.GoalView, error)
	ListByUser(ctx context.Context, owner pgtype.UUID) ([]dbgen.Goal, error)
	ListByTrick(ctx context.Context, owner, trickID pgtype.UUID) ([]dbgen.Goal, error)
	Achievements(ctx context.Context, owner pgtype.UUID) ([]service.GoalAchievement, error)
	Update(ctx context.Context, owner, id pgtype.UUID, p service.UpdateGoalParams) (dbgen.Goal, error)
	MarkAchieved(ctx context.Context, owner, id pgtype.UUID, achievedAt time.Time) (dbgen.Goal, error)
	UnmarkAchieved(ctx context.Context, owner, id pgtype.UUID) (dbgen.Goal, error)
	Delete(ctx context.Context, owner, id pgtype.UUID) error
}

// goalLists is what a goal that belongs to a list needs of
// service.ListService.
type goalLists interface {
	AddGoal(ctx context.Context, owner, listID, goalID pgtype.UUID) error
}

// goalBatches is what setting many goals needs of
// service.GoalBatchService.
type goalBatches interface {
	Set(ctx context.Context, owner pgtype.UUID, p service.GoalBatchParams) ([]dbgen.Goal, error)
}

func registerGoalRoutes(api huma.API, goals goalService, tricks trickViewer, lists goalLists, batches goalBatches, auth authenticator) {
	api = tagged(api, "Goals")

	respondGoal := func(ctx context.Context, user pgtype.UUID, goal dbgen.Goal, err error) (*output[goalBody], error) {
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body, err := respondGoals(ctx, goals, tricks, user, []dbgen.Goal{goal})
		if err != nil {
			return nil, err
		}
		return respond(body[0]), nil
	}

	huma.Register(api, huma.Operation{
		OperationID:   "create-goal",
		Method:        http.MethodPost,
		Path:          "/goals",
		Summary:       "Set a goal on a trick",
		DefaultStatus: http.StatusCreated,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *createGoalInput) (*output[goalBody], error) {
		user := currentUser(ctx)
		b := input.Body
		params := service.CreateGoalParams{
			ID:             b.ID.UUID(),
			TrickID:        b.TrickID.UUID(),
			Description:    b.Description,
			WindowSessions: b.WindowSessions,
			Deadline:       b.Deadline,
			Side:           handSide(b.Side),
			Prop:           propKind(b.Prop),
		}
		if b.Target != nil {
			params.Target = &service.GoalTarget{Metric: dbgen.Metric(b.Metric), Stat: dbgen.GoalStat(b.Stat), Target: *b.Target}
		}
		goal, err := goals.Create(ctx, user.ID, params)
		if err == nil && b.ListID.Valid {
			// The list has to be the user's, and the trick an item of it:
			// AddGoal checks both and appends the item.
			err = lists.AddGoal(ctx, user.ID, b.ListID.UUID(), goal.ID)
		}
		return respondGoal(ctx, user.ID, goal, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "set-goals-batch",
		Method:      http.MethodPost,
		Path:        "/goals/batch",
		Summary:     "Set goals on many tricks at once",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Body struct {
			Metric           string `json:"metric,omitempty" enum:"catches,duration" doc:"The stat goals' metric, with stat; omit both for custom goals"`
			Stat             string `json:"stat,omitempty" enum:"best,mean,total"`
			ListID           ID     `json:"listId,omitzero" doc:"A list of the user's to put every goal on; the tricks join the list"`
			ReplaceListGoals bool   `json:"replaceListGoals,omitempty" doc:"Take every other goal off the list (they stay on their tricks)"`
			Items            []struct {
				ID          ID      `json:"id" doc:"Client-generated UUIDv7, used if the goal is created"`
				TrickID     ID      `json:"trickId,omitzero" doc:"The trick the goal is on"`
				Siteswap    string  `json:"siteswap,omitempty" doc:"Instead of trickId: the user's trick for this siteswap (or a rotation of it), created if they have none"`
				Target      float64 `json:"target,omitempty" doc:"A stat goal's target"`
				Description string  `json:"description,omitempty" maxLength:"200" doc:"A custom goal's text"`
			} `json:"items" minItems:"1" maxItems:"1000"`
		}
	}) (*output[[]goalBody], error) {
		user := currentUser(ctx)
		params := service.GoalBatchParams{
			Metric:           dbgen.Metric(input.Body.Metric),
			Stat:             dbgen.GoalStat(input.Body.Stat),
			ListID:           input.Body.ListID.UUID(),
			Items:            make([]service.GoalBatchItem, len(input.Body.Items)),
			ReplaceListGoals: input.Body.ReplaceListGoals,
		}
		for i, item := range input.Body.Items {
			params.Items[i] = service.GoalBatchItem{
				ID: item.ID.UUID(), TrickID: item.TrickID.UUID(),
				Siteswap: item.Siteswap, Target: item.Target, Description: item.Description,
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
		return respond(body), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-goals",
		Method:      http.MethodGet,
		Path:        "/goals",
		Summary:     "List the user's goals",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		TrickID ID `query:"trickId" doc:"Only this trick's goals"`
	}) (*output[[]goalBody], error) {
		user := currentUser(ctx)
		var list []dbgen.Goal
		var err error
		if input.TrickID.Valid {
			list, err = goals.ListByTrick(ctx, user.ID, input.TrickID.UUID())
		} else {
			list, err = goals.ListByUser(ctx, user.ID)
		}
		if err != nil {
			return nil, serviceErrStatus(err)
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
			return nil, serviceErrStatus(err)
		}
		when := make(map[ID]Time, len(achieved))
		for _, a := range achieved {
			when[ID(a.Goal.ID)] = timeOf(a.At)
		}
		for i := range body {
			body[i].AchievedOn = when[body[i].ID]
		}
		return respond(body), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "update-goal",
		Method:      http.MethodPatch,
		Path:        "/goals/{id}",
		Summary:     "Change a goal",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			Stat           string     `json:"stat,omitempty" enum:"best,mean,total" doc:"A stat goal's new stat and target"`
			Target         float64    `json:"target,omitempty"`
			Description    *string    `json:"description,omitempty" maxLength:"200" doc:"A custom goal's new text"`
			WindowSessions *int32     `json:"windowSessions,omitempty"`
			Deadline       *time.Time `json:"deadline,omitempty"`
			Milestone      *bool      `json:"milestone,omitempty" doc:"Make the goal a milestone, or a plain goal again; omitted leaves it. Refused with 409 while the user has 5 milestones not yet achieved"`
			Prop           string     `json:"prop,omitempty" enum:"balls,clubs,rings,diabolo,poi,hoop,bounce,plates,other" doc:"A stat goal's prop, written as sent; left out, every log of the trick counts"`
		}
	}) (*output[goalBody], error) {
		user := currentUser(ctx)
		goal, err := goals.Update(ctx, user.ID, input.ID.UUID(), service.UpdateGoalParams{
			Stat:           dbgen.GoalStat(input.Body.Stat),
			Target:         input.Body.Target,
			Description:    input.Body.Description,
			WindowSessions: input.Body.WindowSessions,
			Deadline:       input.Body.Deadline,
			Milestone:      input.Body.Milestone,
			Prop:           propKind(input.Body.Prop),
		})
		return respondGoal(ctx, user.ID, goal, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "achieve-goal",
		Method:      http.MethodPost,
		Path:        "/goals/{id}/achieve",
		Summary:     "Tick a goal off",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body *struct {
			AchievedAt *time.Time `json:"achievedAt,omitempty" doc:"When it was achieved, if not just now"`
		}
	}) (*output[goalBody], error) {
		user := currentUser(ctx)
		at := time.Now()
		if input.Body != nil && input.Body.AchievedAt != nil {
			at = *input.Body.AchievedAt
		}
		goal, err := goals.MarkAchieved(ctx, user.ID, input.ID.UUID(), at)
		return respondGoal(ctx, user.ID, goal, err)
	})

	// Takes back a tick, e.g. a custom goal ticked off by mistake.
	huma.Register(api, huma.Operation{
		OperationID: "unachieve-goal",
		Method:      http.MethodDelete,
		Path:        "/goals/{id}/achieve",
		Summary:     "Take back a goal's tick",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[goalBody], error) {
		user := currentUser(ctx)
		goal, err := goals.UnmarkAchieved(ctx, user.ID, input.ID.UUID())
		return respondGoal(ctx, user.ID, goal, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "delete-goal",
		Method:      http.MethodDelete,
		Path:        "/goals/{id}",
		Summary:     "Delete a goal",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*struct{}, error) {
		return done(goals.Delete(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})
}
