package web

import (
	"context"
	"errors"
	"time"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
)

type trickBody struct {
	ID        string  `json:"id"`
	Name      *string `json:"name"`
	CreatedAt string  `json:"createdAt"`
	UpdatedAt string  `json:"updatedAt"`
}

func toTrickBody(t dbgen.Trick) trickBody {
	body := trickBody{
		ID:        t.ID.String(),
		CreatedAt: t.CreatedAt.Time.Format(time.RFC3339),
		UpdatedAt: t.UpdatedAt.Time.Format(time.RFC3339),
	}
	if t.Name.Valid {
		body.Name = &t.Name.String
	}
	return body
}

// serviceErrStatus maps the ownership-check errors TrickService/TagService
// return to the right HTTP status, so handlers don't each hand-roll this.
func serviceErrStatus(err error) error {
	switch {
	case errors.Is(err, service.ErrNotFound):
		return huma.Error404NotFound("not found")
	case errors.Is(err, service.ErrForbidden):
		return huma.Error403Forbidden("not owned by this user")
	default:
		return huma.Error500InternalServerError("unexpected error", err)
	}
}

func registerTrickRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	tricks := service.NewTrickService(deps.Queries)

	huma.Post(api, "/tricks", func(ctx context.Context, input *struct {
		Body struct {
			ID   string `json:"id" doc:"Client-generated UUIDv7"`
			Name string `json:"name" minLength:"1" doc:"Trick name"`
		}
	}) (*struct{ Body trickBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		trick, err := tricks.Create(ctx, user.ID, id, input.Body.Name)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to create trick", err)
		}
		return &struct{ Body trickBody }{Body: toTrickBody(trick)}, nil
	}, requireAuth(api, auth))

	huma.Get(api, "/tricks", func(ctx context.Context, _ *struct{}) (*struct{ Body []trickBody }, error) {
		user, _ := UserFromContext(ctx)
		list, err := tricks.List(ctx, user.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to list tricks", err)
		}
		body := make([]trickBody, len(list))
		for i, t := range list {
			body[i] = toTrickBody(t)
		}
		return &struct{ Body []trickBody }{Body: body}, nil
	}, requireAuth(api, auth))

	huma.Patch(api, "/tricks/{id}", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			Name string `json:"name" minLength:"1" doc:"New trick name"`
		}
	}) (*struct{ Body trickBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		trick, err := tricks.Rename(ctx, user.ID, id, input.Body.Name)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body trickBody }{Body: toTrickBody(trick)}, nil
	}, requireAuth(api, auth))

	huma.Delete(api, "/tricks/{id}", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := tricks.Delete(ctx, user.ID, id); err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))
}
