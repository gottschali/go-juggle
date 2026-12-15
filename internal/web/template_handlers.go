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

// templateBody is a reusable plan: the shape a recurring session has,
// stamped out into a plan when you run it.
type templateBody struct {
	ID          ID                        `json:"id"`
	Name        string                    `json:"name"`
	Description *string                   `json:"description"`
	Icon        *string                   `json:"icon" doc:"A Phosphor icon name, like a list's"`
	CreatedAt   Time                      `json:"createdAt"`
	UpdatedAt   Time                      `json:"updatedAt"`
	Constraints *service.TrickConstraints `json:"constraints,omitempty" doc:"The training constraints (#147) its plans start with; absent for none"`
}

func toTemplateBody(t dbgen.PracticeTemplate) templateBody {
	return templateBody{
		ID:          ID(t.ID),
		Name:        t.Name,
		Description: pgText(t.Description),
		Icon:        pgText(t.Icon),
		CreatedAt:   Time(t.CreatedAt),
		UpdatedAt:   Time(t.UpdatedAt),
		Constraints: toConstraints(t.Constraints),
	}
}

var respondTemplate = render(toTemplateBody)

// templateEntryBody is one entry of a template. The same shape as a plan
// entry minus the progress: a template has no session to read logs from.
type templateEntryBody struct {
	Trick   *trickBody `json:"trick,omitempty"`
	ID      ID         `json:"id"`
	Kind    string     `json:"kind" enum:"trick,note,review_slot"`
	TrickID ID         `json:"trickId" nullable:"true"`
	Note    *string    `json:"note"`
	// Bar is the bar in force, whether the entry's own or the trick's.
	Bar          *barBody `json:"bar"`
	FromOverride bool     `json:"fromOverride" doc:"The bar is this entry's own, not the trick's criterion"`
	Alarm        bool     `json:"alarm" doc:"Ring when a duration gate's target is crossed"`
}

func toTemplateEntryBody(e service.TemplateEntry) templateEntryBody {
	body := templateEntryBody{
		ID:           ID(e.Item.ID),
		Kind:         string(e.Item.Kind),
		TrickID:      ID(e.Item.TrickID),
		Note:         pgText(e.Item.Note),
		Bar:          toBarBody(e.Bar),
		FromOverride: e.FromOverride,
		Alarm:        e.Item.Alarm,
	}
	if e.Trick != nil {
		body.Trick = new(toTrickBody(*e.Trick, e.Viewer))
	}
	return body
}

// createTemplateInput is a template by hand, or seeded from a session's
// plan or from a list, but not from both.
type createTemplateInput struct {
	Body struct {
		ID            NewID   `json:"id"`
		Name          string  `json:"name" minLength:"1"`
		Description   *string `json:"description,omitempty"`
		Icon          *string `json:"icon,omitempty"`
		FromSessionID ID      `json:"fromSessionId,omitzero" doc:"Copy the entries of this session's plan"`
		FromListID    ID      `json:"fromListId,omitzero" doc:"One trick entry per item of this list"`
	}
}

func (in *createTemplateInput) Resolve(huma.Context) []error {
	if in.Body.FromSessionID.Valid && in.Body.FromListID.Valid {
		return []error{&huma.ErrorDetail{
			Location: "body.fromListId", Value: in.Body.FromListID,
			Message: "a template is seeded from a session or from a list, not both",
		}}
	}
	return nil
}

// templateService is what the template routes need of
// service.TemplateService.
type templateService interface {
	List(ctx context.Context, owner pgtype.UUID) ([]dbgen.PracticeTemplate, error)
	Get(ctx context.Context, owner, id pgtype.UUID) (dbgen.PracticeTemplate, error)
	Create(ctx context.Context, owner, id pgtype.UUID, f service.TemplateFields) (dbgen.PracticeTemplate, error)
	FromSession(ctx context.Context, owner, sessionID, newID pgtype.UUID, f service.TemplateFields) (dbgen.PracticeTemplate, error)
	FromList(ctx context.Context, owner, listID, newID pgtype.UUID, f service.TemplateFields) (dbgen.PracticeTemplate, error)
	Update(ctx context.Context, owner, id pgtype.UUID, f service.TemplateFields) (dbgen.PracticeTemplate, error)
	SetConstraints(ctx context.Context, owner, id pgtype.UUID, c *service.TrickConstraints) (dbgen.PracticeTemplate, error)
	Delete(ctx context.Context, owner, id pgtype.UUID) error
	Entries(ctx context.Context, owner, templateID pgtype.UUID) ([]service.TemplateEntry, error)
	ViewEntry(ctx context.Context, owner pgtype.UUID, item dbgen.PracticeTemplateItem) (service.TemplateEntry, error)
	AddEntry(ctx context.Context, owner, templateID, itemID pgtype.UUID, e service.PlanEntry) (dbgen.PracticeTemplateItem, error)
	UpdateEntry(ctx context.Context, owner, itemID pgtype.UUID, note *string, bar *service.Bar, alarm bool) (dbgen.PracticeTemplateItem, error)
	MoveEntry(ctx context.Context, owner, itemID pgtype.UUID, after, before *pgtype.UUID) (dbgen.PracticeTemplateItem, error)
	RemoveEntry(ctx context.Context, owner, itemID pgtype.UUID) error
	Stamp(ctx context.Context, owner, templateID, planID pgtype.UUID, scheduledFor *time.Time) (dbgen.PracticeSession, error)
}

func registerTemplateRoutes(api huma.API, templates templateService, auth authenticator) {
	api = tagged(api, "Templates")

	// respondEntry renders an entry a service call returned.
	respondEntry := func(ctx context.Context, user pgtype.UUID, item dbgen.PracticeTemplateItem, err error) (*output[templateEntryBody], error) {
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return render(toTemplateEntryBody)(templates.ViewEntry(ctx, user, item))
	}

	huma.Register(api, huma.Operation{
		OperationID: "list-practice-templates",
		Method:      http.MethodGet,
		Path:        "/practice-templates",
		Summary:     "List the user's templates",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*output[[]templateBody], error) {
		return renderAll(toTemplateBody)(templates.List(ctx, currentUser(ctx).ID))
	})

	// A template by hand, from a session that went well, or from a
	// list. Seeding from either is a conversion: the template is free to
	// diverge afterwards and nothing keeps them in step.
	huma.Register(api, huma.Operation{
		OperationID:   "create-practice-template",
		Method:        http.MethodPost,
		Path:          "/practice-templates",
		Summary:       "Create a template",
		DefaultStatus: http.StatusCreated,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *createTemplateInput) (*output[templateBody], error) {
		user := currentUser(ctx)
		b := input.Body
		fields := service.TemplateFields{Name: b.Name, Description: b.Description, Icon: b.Icon}
		switch {
		case b.FromSessionID.Valid:
			return respondTemplate(templates.FromSession(ctx, user.ID, b.FromSessionID.UUID(), b.ID.UUID(), fields))
		case b.FromListID.Valid:
			return respondTemplate(templates.FromList(ctx, user.ID, b.FromListID.UUID(), b.ID.UUID(), fields))
		default:
			return respondTemplate(templates.Create(ctx, user.ID, b.ID.UUID(), fields))
		}
	})

	huma.Register(api, huma.Operation{
		OperationID: "get-practice-template",
		Method:      http.MethodGet,
		Path:        "/practice-templates/{id}",
		Summary:     "Get a template",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[templateBody], error) {
		return respondTemplate(templates.Get(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "update-practice-template",
		Method:      http.MethodPatch,
		Path:        "/practice-templates/{id}",
		Summary:     "Change a template's details",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			Name        string  `json:"name" minLength:"1"`
			Description *string `json:"description" doc:"Null clears it"`
			Icon        *string `json:"icon" doc:"Null clears it"`
		}
	}) (*output[templateBody], error) {
		return respondTemplate(templates.Update(ctx, currentUser(ctx).ID, input.ID.UUID(), service.TemplateFields{
			Name: input.Body.Name, Description: input.Body.Description, Icon: input.Body.Icon,
		}))
	})

	// Deleting a template leaves the sessions stamped from it alone:
	// they keep their template_id, so per-template history outlives the
	// blueprint.
	huma.Register(api, huma.Operation{
		OperationID: "set-template-constraints",
		Method:      http.MethodPut,
		Path:        "/practice-templates/{id}/constraints",
		Summary:     "Set a template's training constraints",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			Constraints *service.TrickConstraints `json:"constraints,omitempty"`
		}
	}) (*output[templateBody], error) {
		return respondTemplate(templates.SetConstraints(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.Constraints))
	})

	huma.Register(api, huma.Operation{
		OperationID: "delete-practice-template",
		Method:      http.MethodDelete,
		Path:        "/practice-templates/{id}",
		Summary:     "Delete a template",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*struct{}, error) {
		return done(templates.Delete(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-template-entries",
		Method:      http.MethodGet,
		Path:        "/practice-templates/{id}/entries",
		Summary:     "List a template's entries",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[[]templateEntryBody], error) {
		return renderAll(toTemplateEntryBody)(templates.Entries(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID:   "add-template-entry",
		Method:        http.MethodPost,
		Path:          "/practice-templates/{id}/entries",
		Summary:       "Add an entry to a template",
		DefaultStatus: http.StatusCreated,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body newEntryBody
	}) (*output[templateEntryBody], error) {
		user := currentUser(ctx)
		item, err := templates.AddEntry(ctx, user.ID, input.ID.UUID(), input.Body.ID.UUID(), input.Body.entry())
		return respondEntry(ctx, user.ID, item, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "update-template-entry",
		Method:      http.MethodPatch,
		Path:        "/practice-template-entries/{id}",
		Summary:     "Change a template entry",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body entryUpdateBody
	}) (*output[templateEntryBody], error) {
		user := currentUser(ctx)
		item, err := templates.UpdateEntry(ctx, user.ID, input.ID.UUID(), input.Body.Note, input.Body.Bar.toBar(), input.Body.Alarm)
		return respondEntry(ctx, user.ID, item, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "move-template-entry",
		Method:      http.MethodPost,
		Path:        "/practice-template-entries/{id}/move",
		Summary:     "Move a template entry between two others",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body entryMoveBody
	}) (*output[templateEntryBody], error) {
		user := currentUser(ctx)
		item, err := templates.MoveEntry(ctx, user.ID, input.ID.UUID(), (*pgtype.UUID)(input.Body.AfterID), (*pgtype.UUID)(input.Body.BeforeID))
		return respondEntry(ctx, user.ID, item, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "delete-template-entry",
		Method:      http.MethodDelete,
		Path:        "/practice-template-entries/{id}",
		Summary:     "Remove an entry from a template",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*struct{}, error) {
		return done(templates.RemoveEntry(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	// Running a template: it is stamped into a plan, which is then an
	// ordinary plan, editable before and during the session.
	huma.Register(api, huma.Operation{
		OperationID:   "stamp-practice-template",
		Method:        http.MethodPost,
		Path:          "/practice-templates/{id}/plan",
		Summary:       "Plan a session from a template",
		DefaultStatus: http.StatusCreated,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			ID           NewID   `json:"id" doc:"Client-generated UUIDv7 for the plan"`
			ScheduledFor *string `json:"scheduledFor,omitempty" doc:"Local day YYYY-MM-DD; omit for the Up next queue, which must be free"`
		}
	}) (*output[planBody], error) {
		day, err := parseDay(input.Body.ScheduledFor)
		if err != nil {
			return nil, err
		}
		return respondPlan(templates.Stamp(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.ID.UUID(), day))
	})
}
