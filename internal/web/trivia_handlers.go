package web

import (
	"context"
	"errors"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
)

type triviaBody struct {
	ID       string `json:"id"`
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
	ID          string  `json:"id" doc:"Client-generated UUIDv7"`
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
		ID: pgUUID(t.ID), Notation: t.Notation, Title: t.Title, Description: pgText(t.Description),
		LinkURL: pgText(t.LinkUrl), ImagePath: pgText(t.ImagePath), ImageCredit: pgText(t.ImageCredit),
		ImageSource: pgText(t.ImageSource), Builtin: t.BuiltinKey.Valid,
	}
}

func triviaStatus(err error) error {
	if errors.Is(err, service.ErrInvalidTrivia) {
		return huma.Error422UnprocessableEntity(err.Error())
	}
	if errors.Is(err, service.ErrForbidden) {
		return huma.Error403Forbidden(err.Error())
	}
	return adminStatus(err)
}

func registerTriviaRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	trivia := service.NewTriviaService(deps.Queries)

	// Public: the Info page shows trivia to everyone, signed in or not.
	huma.Get(api, "/trivia", func(ctx context.Context, input *struct {
		Siteswap string `query:"siteswap" required:"true" maxLength:"200" example:"5111" doc:"Facts about this pattern and its rotations"`
	}) (*struct{ Body []triviaBody }, error) {
		rows, err := trivia.List(ctx, input.Siteswap)
		if err != nil {
			return nil, triviaStatus(err)
		}
		body := make([]triviaBody, len(rows))
		for i, t := range rows {
			body[i] = toTriviaBody(t)
		}
		return &struct{ Body []triviaBody }{Body: body}, nil
	})

	huma.Post(api, "/trivia", func(ctx context.Context, input *struct {
		Body triviaCreateBody
	}) (*struct{ Body triviaBody }, error) {
		user, _ := UserFromContext(ctx)
		b := input.Body
		id, err := parseNewUUID(b.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		t, err := trivia.Create(ctx, user, id, triviaFieldsBody{
			Notation: b.Notation, Title: b.Title, Description: b.Description, LinkURL: b.LinkURL,
			ImagePath: b.ImagePath, ImageCredit: b.ImageCredit, ImageSource: b.ImageSource,
		}.fields())
		if err != nil {
			return nil, triviaStatus(err)
		}
		return &struct{ Body triviaBody }{Body: toTriviaBody(t)}, nil
	}, requireAuth(api, auth))

	huma.Put(api, "/trivia/{id}", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body triviaFieldsBody
	}) (*struct{ Body triviaBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		t, err := trivia.Update(ctx, user, id, input.Body.fields())
		if err != nil {
			return nil, triviaStatus(err)
		}
		return &struct{ Body triviaBody }{Body: toTriviaBody(t)}, nil
	}, requireAuth(api, auth))

	huma.Delete(api, "/trivia/{id}", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := trivia.Delete(ctx, user, id); err != nil {
			return nil, triviaStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))
}
