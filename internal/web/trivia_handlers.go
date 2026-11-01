package web

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

type triviaBody struct {
	ID       ID     `json:"id"`
	Notation string `json:"notation" doc:"The pattern as the fact has it, which may be a rotation of the one asked for"`
	Title    string `json:"title"`
	// Plain text, never markup.
	Description *string `json:"description"`
	LinkURL     *string `json:"linkUrl" doc:"An http(s) URL, or a path within the app"`
	ImagePath   *string `json:"imagePath" doc:"A picture the app serves, relative to its base URL (flags/towns/1115.png)"`
	ImageCredit *string `json:"imageCredit" doc:"Who to credit for the picture"`
	ImageSource *string `json:"imageSource" doc:"Where the original picture is, an http(s) URL"`
	Builtin     bool    `json:"builtin" doc:"Loaded from the app's data, so it can't be edited or deleted"`
}

type triviaFieldsBody struct {
	Notation    string  `json:"notation" minLength:"1" maxLength:"200" doc:"The siteswap the fact is about"`
	Title       string  `json:"title" minLength:"1" maxLength:"200"`
	Description *string `json:"description,omitempty" maxLength:"2000"`
	LinkURL     *string `json:"linkUrl,omitempty" maxLength:"2000"`
	ImagePath   *string `json:"imagePath,omitempty" maxLength:"300"`
	ImageCredit *string `json:"imageCredit,omitempty" maxLength:"300"`
	ImageSource *string `json:"imageSource,omitempty" maxLength:"2000"`
}

// triviaCreateBody is triviaFieldsBody plus the new fact's id. Spelled out
// rather than embedding triviaFieldsBody: huma's schema leaves embedded
// fields out.
type triviaCreateBody struct {
	ID          NewID   `json:"id"`
	Notation    string  `json:"notation" minLength:"1" maxLength:"200" doc:"The siteswap the fact is about"`
	Title       string  `json:"title" minLength:"1" maxLength:"200"`
	Description *string `json:"description,omitempty" maxLength:"2000"`
	LinkURL     *string `json:"linkUrl,omitempty" maxLength:"2000"`
	ImagePath   *string `json:"imagePath,omitempty" maxLength:"300"`
	ImageCredit *string `json:"imageCredit,omitempty" maxLength:"300"`
	ImageSource *string `json:"imageSource,omitempty" maxLength:"2000"`
}

func (b triviaFieldsBody) fields() service.TriviaFields {
	return service.TriviaFields{
		Notation: b.Notation, Title: b.Title, Description: b.Description, LinkURL: b.LinkURL,
		ImagePath: b.ImagePath, ImageCredit: b.ImageCredit, ImageSource: b.ImageSource,
	}
}

func toTriviaBody(t dbgen.Trivia) triviaBody {
	return triviaBody{
		ID: ID(t.ID), Notation: t.Notation, Title: t.Title, Description: pgText(t.Description),
		LinkURL: pgText(t.LinkUrl), ImagePath: pgText(t.ImagePath), ImageCredit: pgText(t.ImageCredit),
		ImageSource: pgText(t.ImageSource), Builtin: t.BuiltinKey.Valid,
	}
}

var respondTrivia = render(toTriviaBody)

// triviaService is what the trivia routes need of service.TriviaService.
type triviaService interface {
	List(ctx context.Context, notation string) ([]dbgen.Trivia, error)
	Create(ctx context.Context, admin dbgen.User, id pgtype.UUID, f service.TriviaFields) (dbgen.Trivia, error)
	Update(ctx context.Context, admin dbgen.User, id pgtype.UUID, f service.TriviaFields) (dbgen.Trivia, error)
	Delete(ctx context.Context, admin dbgen.User, id pgtype.UUID) error
}

func registerTriviaRoutes(api huma.API, trivia triviaService, auth authenticator) {
	api = tagged(api, "Trivia")

	// Public: the Info page shows trivia to everyone, signed in or not.
	huma.Register(api, huma.Operation{
		OperationID: "list-trivia",
		Method:      http.MethodGet,
		Path:        "/trivia",
		Summary:     "List the facts about a pattern",
	}, func(ctx context.Context, input *struct {
		Siteswap string `query:"siteswap" required:"true" maxLength:"200" example:"5111" doc:"Facts about this pattern and its rotations"`
	}) (*output[[]triviaBody], error) {
		return renderAll(toTriviaBody)(trivia.List(ctx, input.Siteswap))
	})

	huma.Register(api, huma.Operation{
		OperationID:   "create-trivia",
		Method:        http.MethodPost,
		Path:          "/trivia",
		Summary:       "Add a fact about a pattern",
		DefaultStatus: http.StatusCreated,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Body triviaCreateBody
	}) (*output[triviaBody], error) {
		b := input.Body
		return respondTrivia(trivia.Create(ctx, currentUser(ctx), b.ID.UUID(), triviaFieldsBody{
			Notation: b.Notation, Title: b.Title, Description: b.Description, LinkURL: b.LinkURL,
			ImagePath: b.ImagePath, ImageCredit: b.ImageCredit, ImageSource: b.ImageSource,
		}.fields()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "update-trivia",
		Method:      http.MethodPut,
		Path:        "/trivia/{id}",
		Summary:     "Change a fact",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body triviaFieldsBody
	}) (*output[triviaBody], error) {
		return respondTrivia(trivia.Update(ctx, currentUser(ctx), input.ID.UUID(), input.Body.fields()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "delete-trivia",
		Method:      http.MethodDelete,
		Path:        "/trivia/{id}",
		Summary:     "Delete a fact",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*struct{}, error) {
		return done(trivia.Delete(ctx, currentUser(ctx), input.ID.UUID()))
	})
}
