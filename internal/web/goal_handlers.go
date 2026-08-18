package web

import (
	"context"
	"time"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
)

type goalBody struct {
	ID             string  `json:"id"`
	TrickID        string  `json:"trickId"`
	Metric         string  `json:"metric"`
	Stat           string  `json:"stat"`
	Comparator     string  `json:"comparator"`
	Target         float64 `json:"target"`
	WindowSessions *int32  `json:"windowSessions"`
	Deadline       *string `json:"deadline"`
	AchievedAt     *string `json:"achievedAt"`
	CreatedAt      string  `json:"createdAt"`
	UpdatedAt      string  `json:"updatedAt"`
}

func toGoalBody(g dbgen.Goal) goalBody {
	target := 0.0
	if v := pgNumeric(g.Target); v != nil {
		target = *v
	}
	return goalBody{
		ID:             pgUUID(g.ID),
		TrickID:        pgUUID(g.TrickID),
		Metric:         string(g.Metric),
		Stat:           string(g.Stat),
		Comparator:     string(g.Comparator),
		Target:         target,
		WindowSessions: pgInt4Optional(g.WindowSessions),
		Deadline:       pgTimeOptional(g.Deadline),
		AchievedAt:     pgTimeOptional(g.AchievedAt),
		CreatedAt:      pgTime(g.CreatedAt),
		UpdatedAt:      pgTime(g.UpdatedAt),
	}
}

func registerGoalRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	tricks := service.NewTrickService(deps.Queries)
	goals := service.NewGoalService(deps.Queries)

	huma.Post(api, "/goals", func(ctx context.Context, input *struct {
		Body struct {
			ID             string  `json:"id" doc:"Client-generated UUIDv7"`
			TrickID        string  `json:"trickId"`
			Metric         string  `json:"metric" enum:"catches,duration,qualify"`
			Stat           string  `json:"stat" enum:"best,mean,consistency,total"`
			Comparator     string  `json:"comparator" enum:"gte,lte"`
			Target         float64 `json:"target"`
			WindowSessions *int32  `json:"windowSessions,omitempty"`
			Deadline       *string `json:"deadline,omitempty" format:"date-time"`
		}
	}) (*struct{ Body goalBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		trickID, err := parseUUID(input.Body.TrickID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if _, err := tricks.Get(ctx, user.ID, trickID); err != nil {
			return nil, serviceErrStatus(err)
		}
		deadline, err := parseOptionalTime(input.Body.Deadline)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		goal, err := goals.Create(ctx, user.ID, service.CreateGoalParams{
			ID:             id,
			TrickID:        trickID,
			Metric:         dbgen.Metric(input.Body.Metric),
			Stat:           dbgen.GoalStat(input.Body.Stat),
			Comparator:     dbgen.Comparator(input.Body.Comparator),
			Target:         input.Body.Target,
			WindowSessions: input.Body.WindowSessions,
			Deadline:       deadline,
		})
		if err != nil {
			return nil, dbConstraintStatus(err)
		}
		return &struct{ Body goalBody }{Body: toGoalBody(goal)}, nil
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
		body := make([]goalBody, len(list))
		for i, g := range list {
			body[i] = toGoalBody(g)
		}
		return &struct{ Body []goalBody }{Body: body}, nil
	}, requireAuth(api, auth))

	huma.Patch(api, "/goals/{id}", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			Stat           string  `json:"stat" enum:"best,mean,consistency,total"`
			Comparator     string  `json:"comparator" enum:"gte,lte"`
			Target         float64 `json:"target"`
			WindowSessions *int32  `json:"windowSessions,omitempty"`
			Deadline       *string `json:"deadline,omitempty" format:"date-time"`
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
			WindowSessions: input.Body.WindowSessions,
			Deadline:       deadline,
		})
		if err != nil {
			return nil, dbConstraintStatus(err)
		}
		return &struct{ Body goalBody }{Body: toGoalBody(goal)}, nil
	}, requireAuth(api, auth))

	huma.Post(api, "/goals/{id}/achieve", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body goalBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		goal, err := goals.MarkAchieved(ctx, user.ID, id, time.Now())
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body goalBody }{Body: toGoalBody(goal)}, nil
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
