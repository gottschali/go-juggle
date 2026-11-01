package web

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

type tagBody struct {
	ID      ID      `json:"id"`
	Name    string  `json:"name"`
	Color   *string `json:"color" doc:"The tag's palette color, null when the app derives one from its id"`
	IsFixed bool    `json:"isFixed" doc:"System tags (owned by no user) can't be renamed or deleted"`
}

type tagAssignmentBody struct {
	TrickID ID `json:"trickId"`
	TagID   ID `json:"tagId"`
}

func toTagBody(t dbgen.Tag) tagBody {
	return tagBody{ID: ID(t.ID), Name: t.Name, Color: pgText(t.Color), IsFixed: t.IsFixed}
}

var (
	respondTag  = render(toTagBody)
	respondTags = renderAll(toTagBody)
)

// trickTagPath names a tag on a trick.
type trickTagPath struct {
	ID    ID `path:"id"`
	TagID ID `path:"tagId"`
}

// tagService is what the tag routes need of service.TagService.
type tagService interface {
	Create(ctx context.Context, owner, id pgtype.UUID, name string, color *string) (dbgen.Tag, error)
	ListForOwner(ctx context.Context, owner pgtype.UUID) ([]dbgen.Tag, error)
	ListForTrick(ctx context.Context, trickID, taggedBy pgtype.UUID) ([]dbgen.Tag, error)
	Assignments(ctx context.Context, user pgtype.UUID) ([]dbgen.ListTagAssignmentsRow, error)
	AssignToTrick(ctx context.Context, trickID, tagID, taggedBy pgtype.UUID) error
	RemoveFromTrick(ctx context.Context, trickID, tagID, taggedBy pgtype.UUID) error
	Update(ctx context.Context, owner, id pgtype.UUID, p service.TagPatch) (dbgen.Tag, error)
	Delete(ctx context.Context, owner, id pgtype.UUID) error
}

func registerTagRoutes(api huma.API, tags tagService, auth authenticator) {
	api = tagged(api, "Tags")

	huma.Register(api, huma.Operation{
		OperationID: "list-tags",
		Method:      http.MethodGet,
		Path:        "/tags",
		Summary:     "List the user's tags",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*output[[]tagBody], error) {
		return respondTags(tags.ListForOwner(ctx, currentUser(ctx).ID))
	})

	// Which of the user's tags are on which tricks, all at once: for
	// tables of tricks that show and filter by tags.
	huma.Register(api, huma.Operation{
		OperationID: "list-tag-assignments",
		Method:      http.MethodGet,
		Path:        "/tags/assignments",
		Summary:     "List which tags are on which tricks",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*output[[]tagAssignmentBody], error) {
		return renderAll(func(r dbgen.ListTagAssignmentsRow) tagAssignmentBody {
			return tagAssignmentBody{TrickID: ID(r.TrickID), TagID: ID(r.TagID)}
		})(tags.Assignments(ctx, currentUser(ctx).ID))
	})

	huma.Register(api, huma.Operation{
		OperationID:   "create-tag",
		Method:        http.MethodPost,
		Path:          "/tags",
		Summary:       "Create a tag",
		DefaultStatus: http.StatusCreated,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Body struct {
			ID    NewID   `json:"id"`
			Name  string  `json:"name" minLength:"1" doc:"Tag name"`
			Color *string `json:"color,omitempty" doc:"A palette color name; omitted lets the app derive one"`
		}
	}) (*output[tagBody], error) {
		return respondTag(tags.Create(ctx, currentUser(ctx).ID, input.Body.ID.UUID(), input.Body.Name, input.Body.Color))
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-trick-tags",
		Method:      http.MethodGet,
		Path:        "/tricks/{id}/tags",
		Summary:     "List the user's tags on a trick",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[[]tagBody], error) {
		return respondTags(tags.ListForTrick(ctx, input.ID.UUID(), currentUser(ctx).ID))
	})

	huma.Register(api, huma.Operation{
		OperationID: "tag-trick",
		Method:      http.MethodPost,
		Path:        "/tricks/{id}/tags/{tagId}",
		Summary:     "Put a tag on a trick",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *trickTagPath) (*struct{}, error) {
		return done(tags.AssignToTrick(ctx, input.ID.UUID(), input.TagID.UUID(), currentUser(ctx).ID))
	})

	huma.Register(api, huma.Operation{
		OperationID: "untag-trick",
		Method:      http.MethodDelete,
		Path:        "/tricks/{id}/tags/{tagId}",
		Summary:     "Take a tag off a trick",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *trickTagPath) (*struct{}, error) {
		return done(tags.RemoveFromTrick(ctx, input.ID.UUID(), input.TagID.UUID(), currentUser(ctx).ID))
	})

	huma.Register(api, huma.Operation{
		OperationID: "update-tag",
		Method:      http.MethodPatch,
		Path:        "/tags/{id}",
		Summary:     "Rename or recolor a tag",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			Name  *string `json:"name,omitempty" minLength:"1" doc:"New tag name"`
			Color *string `json:"color,omitempty" doc:"A palette color name; empty clears it"`
		}
	}) (*output[tagBody], error) {
		return respondTag(tags.Update(ctx, currentUser(ctx).ID, input.ID.UUID(), service.TagPatch{Name: input.Body.Name, Color: input.Body.Color}))
	})

	huma.Register(api, huma.Operation{
		OperationID: "delete-tag",
		Method:      http.MethodDelete,
		Path:        "/tags/{id}",
		Summary:     "Delete a tag",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*struct{}, error) {
		return done(tags.Delete(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})
}
