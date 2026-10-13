package web

import (
	"context"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

type projectBody struct {
	ID          string     `json:"id"`
	Name        string     `json:"name"`
	Description *string    `json:"description"`
	Icon        *string    `json:"icon" doc:"One emoji or character shown on the project's goals, null for none"`
	Goals       []goalBody `json:"goals" nullable:"false" doc:"In the order they were added"`
	// Total counts achieved goals only; Relative averages every goal's
	// progress, so it moves with each log.
	TotalCompletion    float64 `json:"totalCompletion" doc:"Share of goals achieved, 0 to 1"`
	RelativeCompletion float64 `json:"relativeCompletion" doc:"Mean of the goals' progress, 0 to 1"`
	Completed          bool    `json:"completed" doc:"Every goal is achieved"`
	Visibility         string  `json:"visibility" enum:"private,shared" doc:"shared: anyone with the link can see the project and its progress"`
	Owned              bool    `json:"owned" doc:"Whether the current user owns, and so can edit, this project"`
	Owner              string  `json:"owner" doc:"The owner's username"`
	CreatedAt          string  `json:"createdAt"`
	UpdatedAt          string  `json:"updatedAt"`
}

func projectStatus(err error) error {
	return serviceErrStatus(err)
}

func registerProjectRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	projects := service.NewProjectService(deps.Queries, deps.DB)
	tricks := service.NewTrickService(deps.Queries, deps.DB)

	toBody := func(ctx context.Context, p service.ProjectView, viewer pgtype.UUID) (projectBody, error) {
		goals, err := goalBodies(ctx, tricks, p.Goals)
		if err != nil {
			return projectBody{}, err
		}
		return projectBody{
			ID:                 pgUUID(p.ID),
			Name:               p.Name,
			Description:        pgText(p.Description),
			Icon:               pgText(p.Icon),
			Goals:              goals,
			TotalCompletion:    p.Completion.Total,
			RelativeCompletion: p.Completion.Relative,
			Completed:          p.Completion.Completed(),
			Visibility:         string(p.Visibility),
			Owned:              p.UserID == viewer,
			CreatedAt:          pgTime(p.CreatedAt),
			UpdatedAt:          pgTime(p.UpdatedAt),
		}, nil
	}
	// ownerName is the username shown on a project shared with others.
	ownerName := func(ctx context.Context, owner pgtype.UUID) (string, error) {
		u, err := deps.Queries.GetUserByID(ctx, owner)
		if err != nil {
			return "", huma.Error500InternalServerError("failed to load project owner", err)
		}
		return u.Username, nil
	}
	respond := func(ctx context.Context, user dbgen.User, id pgtype.UUID) (*struct{ Body projectBody }, error) {
		view, err := projects.GetReadable(ctx, user.ID, id)
		if err != nil {
			return nil, projectStatus(err)
		}
		body, err := toBody(ctx, view, user.ID)
		if err != nil {
			return nil, err
		}
		if body.Owner, err = ownerName(ctx, view.UserID); err != nil {
			return nil, err
		}
		return &struct{ Body projectBody }{Body: body}, nil
	}

	huma.Get(api, "/projects", func(ctx context.Context, _ *struct{}) (*struct{ Body []projectBody }, error) {
		user, _ := UserFromContext(ctx)
		views, err := projects.List(ctx, user.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to list projects", err)
		}
		body := make([]projectBody, len(views))
		for i, v := range views {
			if body[i], err = toBody(ctx, v, user.ID); err != nil {
				return nil, err
			}
			body[i].Owner = user.Username
		}
		return &struct{ Body []projectBody }{Body: body}, nil
	}, requireAuth(api, auth))

	huma.Post(api, "/projects", func(ctx context.Context, input *struct {
		Body struct {
			ID          string   `json:"id" doc:"Client-generated UUIDv7"`
			Name        string   `json:"name" minLength:"1"`
			Description *string  `json:"description,omitempty"`
			GoalIDs     []string `json:"goalIds,omitempty" doc:"The user's goals to start the project with, if any"`
			Visibility  string   `json:"visibility,omitempty" enum:"private,shared" default:"private"`
			Icon        string   `json:"icon,omitempty" doc:"One emoji or character"`
		}
	}) (*struct{ Body projectBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseNewUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		goalIDs := make([]pgtype.UUID, len(input.Body.GoalIDs))
		for i, raw := range input.Body.GoalIDs {
			if goalIDs[i], err = parseUUID(raw); err != nil {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
		}
		project, err := projects.Create(ctx, user.ID, id, input.Body.Name, input.Body.Description, goalIDs)
		if err != nil {
			return nil, projectStatus(err)
		}
		var patch service.ProjectPatch
		if v := dbgen.ProjectVisibility(input.Body.Visibility); v != "" && v != project.Visibility {
			patch.Visibility = &v
		}
		if input.Body.Icon != "" {
			patch.Icon = &input.Body.Icon
		}
		if patch.Visibility != nil || patch.Icon != nil {
			if _, err := projects.Update(ctx, user.ID, id, patch); err != nil {
				return nil, projectStatus(err)
			}
		}
		return respond(ctx, user, project.ID)
	}, requireAuth(api, auth))

	huma.Get(api, "/projects/{id}", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body projectBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		return respond(ctx, user, id)
	}, optionalAuth(auth))

	huma.Patch(api, "/projects/{id}", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			Name        *string `json:"name,omitempty" minLength:"1"`
			Description *string `json:"description,omitempty" doc:"Empty clears it"`
			Visibility  *string `json:"visibility,omitempty" enum:"private,shared"`
			Icon        *string `json:"icon,omitempty" doc:"One emoji or character; empty clears it"`
		}
	}) (*struct{ Body projectBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		patch := service.ProjectPatch{Name: input.Body.Name, Description: input.Body.Description, Icon: input.Body.Icon}
		if input.Body.Visibility != nil {
			v := dbgen.ProjectVisibility(*input.Body.Visibility)
			patch.Visibility = &v
		}
		if _, err := projects.Update(ctx, user.ID, id, patch); err != nil {
			return nil, projectStatus(err)
		}
		return respond(ctx, user, id)
	}, requireAuth(api, auth))

	huma.Delete(api, "/projects/{id}", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := projects.Delete(ctx, user.ID, id); err != nil {
			return nil, projectStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))

	type goalPath struct {
		ID     string `path:"id"`
		GoalID string `path:"goalId"`
	}
	parseGoalPath := func(in *goalPath) (pgtype.UUID, pgtype.UUID, error) {
		id, err := parseUUID(in.ID)
		if err != nil {
			return id, id, huma.Error422UnprocessableEntity(err.Error())
		}
		goalID, err := parseUUID(in.GoalID)
		if err != nil {
			return id, goalID, huma.Error422UnprocessableEntity(err.Error())
		}
		return id, goalID, nil
	}

	huma.Put(api, "/projects/{id}/goals/{goalId}", func(ctx context.Context, input *goalPath) (*struct{ Body projectBody }, error) {
		user, _ := UserFromContext(ctx)
		id, goalID, err := parseGoalPath(input)
		if err != nil {
			return nil, err
		}
		if err := projects.AddGoal(ctx, user.ID, id, goalID); err != nil {
			return nil, projectStatus(err)
		}
		return respond(ctx, user, id)
	}, requireAuth(api, auth))

	huma.Delete(api, "/projects/{id}/goals/{goalId}", func(ctx context.Context, input *goalPath) (*struct{ Body projectBody }, error) {
		user, _ := UserFromContext(ctx)
		id, goalID, err := parseGoalPath(input)
		if err != nil {
			return nil, err
		}
		if err := projects.RemoveGoal(ctx, user.ID, id, goalID); err != nil {
			return nil, projectStatus(err)
		}
		return respond(ctx, user, id)
	}, requireAuth(api, auth))
}
