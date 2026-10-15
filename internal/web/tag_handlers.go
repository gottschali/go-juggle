package web

import (
	"context"
	"errors"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
)

type tagBody struct {
	ID      string  `json:"id"`
	Name    string  `json:"name"`
	Color   *string `json:"color" doc:"The tag's palette color, null when the app derives one from its id"`
	IsFixed bool    `json:"isFixed" doc:"System tags (owned by no user) can't be renamed or deleted"`
}

type tagAssignmentBody struct {
	TrickID string `json:"trickId"`
	TagID   string `json:"tagId"`
}

func toTagBody(t dbgen.Tag) tagBody {
	return tagBody{ID: pgUUID(t.ID), Name: t.Name, Color: pgText(t.Color), IsFixed: t.IsFixed}
}

func registerTagRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	tricks := service.NewTrickService(deps.Queries, deps.DB)
	tags := service.NewTagService(deps.Queries)

	huma.Get(api, "/tags", func(ctx context.Context, _ *struct{}) (*struct{ Body []tagBody }, error) {
		user, _ := UserFromContext(ctx)
		list, err := tags.ListForOwner(ctx, user.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to list tags", err)
		}
		body := make([]tagBody, len(list))
		for i, t := range list {
			body[i] = toTagBody(t)
		}
		return &struct{ Body []tagBody }{Body: body}, nil
	}, requireAuth(api, auth))

	// Which of the user's tags are on which tricks, all at once: for
	// tables of tricks that show and filter by tags.
	huma.Get(api, "/tags/assignments", func(ctx context.Context, _ *struct{}) (*struct{ Body []tagAssignmentBody }, error) {
		user, _ := UserFromContext(ctx)
		rows, err := tags.Assignments(ctx, user.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to list tag assignments", err)
		}
		body := make([]tagAssignmentBody, len(rows))
		for i, r := range rows {
			body[i] = tagAssignmentBody{TrickID: pgUUID(r.TrickID), TagID: pgUUID(r.TagID)}
		}
		return &struct{ Body []tagAssignmentBody }{Body: body}, nil
	}, requireAuth(api, auth))

	huma.Post(api, "/tags", func(ctx context.Context, input *struct {
		Body struct {
			ID    string  `json:"id" doc:"Client-generated UUIDv7"`
			Name  string  `json:"name" minLength:"1" doc:"Tag name"`
			Color *string `json:"color,omitempty" doc:"A palette color name; omitted lets the app derive one"`
		}
	}) (*struct{ Body tagBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseNewUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		tag, err := tags.Create(ctx, user.ID, id, input.Body.Name, input.Body.Color)
		if err != nil {
			if errors.Is(err, service.ErrInvalidTagColor) {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
			return nil, huma.Error500InternalServerError("failed to create tag", err)
		}
		return &struct{ Body tagBody }{Body: toTagBody(tag)}, nil
	}, requireAuth(api, auth))

	huma.Get(api, "/tricks/{id}/tags", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body []tagBody }, error) {
		user, _ := UserFromContext(ctx)
		trickID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if _, err := tricks.GetReadable(ctx, user.ID, trickID); err != nil {
			return nil, serviceErrStatus(err)
		}
		list, err := tags.ListForTrick(ctx, trickID, user.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to list trick tags", err)
		}
		body := make([]tagBody, len(list))
		for i, t := range list {
			body[i] = toTagBody(t)
		}
		return &struct{ Body []tagBody }{Body: body}, nil
	}, requireAuth(api, auth))

	huma.Post(api, "/tricks/{id}/tags/{tagId}", func(ctx context.Context, input *struct {
		ID    string `path:"id"`
		TagID string `path:"tagId"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		trickID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		tagID, err := parseUUID(input.TagID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if _, err := tricks.GetReadable(ctx, user.ID, trickID); err != nil {
			return nil, serviceErrStatus(err)
		}
		if err := tags.AssignToTrick(ctx, trickID, tagID, user.ID); err != nil {
			return nil, huma.Error500InternalServerError("failed to assign tag", err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))

	huma.Delete(api, "/tricks/{id}/tags/{tagId}", func(ctx context.Context, input *struct {
		ID    string `path:"id"`
		TagID string `path:"tagId"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		trickID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		tagID, err := parseUUID(input.TagID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if _, err := tricks.GetReadable(ctx, user.ID, trickID); err != nil {
			return nil, serviceErrStatus(err)
		}
		if err := tags.RemoveFromTrick(ctx, trickID, tagID, user.ID); err != nil {
			return nil, huma.Error500InternalServerError("failed to remove tag", err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))

	huma.Patch(api, "/tags/{id}", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			Name  *string `json:"name,omitempty" minLength:"1" doc:"New tag name"`
			Color *string `json:"color,omitempty" doc:"A palette color name; empty clears it"`
		}
	}) (*struct{ Body tagBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		tag, err := tags.Update(ctx, user.ID, id, service.TagPatch{Name: input.Body.Name, Color: input.Body.Color})
		if err != nil {
			if errors.Is(err, service.ErrInvalidTagColor) {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body tagBody }{Body: toTagBody(tag)}, nil
	}, requireAuth(api, auth))

	huma.Delete(api, "/tags/{id}", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := tags.Delete(ctx, user.ID, id); err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))
}
