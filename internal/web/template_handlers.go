package web

import (
	"context"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

// templateBody is a reusable plan: the shape a recurring session has,
// stamped out into a plan when you run it.
type templateBody struct {
	ID          string                    `json:"id"`
	Name        string                    `json:"name"`
	Description *string                   `json:"description"`
	Icon        *string                   `json:"icon" doc:"A Phosphor icon name, like a list's"`
	CreatedAt   string                    `json:"createdAt"`
	UpdatedAt   string                    `json:"updatedAt"`
	Constraints *service.TrickConstraints `json:"constraints,omitempty" doc:"The training constraints (#147) its plans start with; absent for none"`
}

func toTemplateBody(t dbgen.PracticeTemplate) templateBody {
	return templateBody{
		ID:          pgUUID(t.ID),
		Name:        t.Name,
		Description: pgText(t.Description),
		Icon:        pgText(t.Icon),
		CreatedAt:   pgTime(t.CreatedAt),
		UpdatedAt:   pgTime(t.UpdatedAt),
		Constraints: toConstraints(t.Constraints),
	}
}

// templateEntryBody is one entry of a template. The same shape as a plan
// entry minus the progress: a template has no session to read logs from.
type templateEntryBody struct {
	ID      string  `json:"id"`
	Kind    string  `json:"kind" enum:"trick,note,review_slot"`
	TrickID *string `json:"trickId"`
	Note    *string `json:"note"`
	// Bar is the bar in force, whether the entry's own or the trick's.
	Bar          *barBody `json:"bar"`
	FromOverride bool     `json:"fromOverride" doc:"The bar is this entry's own, not the trick's criterion"`
	Alarm        bool     `json:"alarm" doc:"Ring when a duration gate's target is crossed"`
}

func toTemplateEntryBody(e service.TemplateEntry) templateEntryBody {
	return templateEntryBody{
		ID:           pgUUID(e.Item.ID),
		Kind:         string(e.Item.Kind),
		TrickID:      pgUUIDOptional(e.Item.TrickID),
		Note:         pgText(e.Item.Note),
		Bar:          toBarBody(e.Bar),
		FromOverride: e.FromOverride,
		Alarm:        e.Item.Alarm,
	}
}

func registerTemplateRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	tricks := service.NewTrickService(deps.Queries, deps.DB)
	templates := service.NewTemplateService(deps.DB, deps.Queries, tricks)

	huma.Get(api, "/practice-templates", func(ctx context.Context, _ *struct{}) (*struct{ Body []templateBody }, error) {
		user, _ := UserFromContext(ctx)
		list, err := templates.List(ctx, user.ID)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := make([]templateBody, len(list))
		for i, t := range list {
			body[i] = toTemplateBody(t)
		}
		return &struct{ Body []templateBody }{Body: body}, nil
	}, requireAuth(api, auth))

	// A template by hand, from a session that went well, or from a
	// list. Seeding from either is a conversion: the template is free to
	// diverge afterwards and nothing keeps them in step.
	huma.Post(api, "/practice-templates", func(ctx context.Context, input *struct {
		Body struct {
			ID            string  `json:"id" doc:"Client-generated UUIDv7"`
			Name          string  `json:"name" minLength:"1"`
			Description   *string `json:"description,omitempty"`
			Icon          *string `json:"icon,omitempty"`
			FromSessionID *string `json:"fromSessionId,omitempty" doc:"Copy the entries of this session's plan"`
			FromListID    *string `json:"fromListId,omitempty" doc:"One trick entry per item of this list"`
		}
	}) (*struct{ Body templateBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseNewUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if input.Body.FromSessionID != nil && input.Body.FromListID != nil {
			return nil, huma.Error422UnprocessableEntity("a template is seeded from a session or from a list, not both")
		}
		fields := service.TemplateFields{
			Name: input.Body.Name, Description: input.Body.Description, Icon: input.Body.Icon,
		}
		var template dbgen.PracticeTemplate
		switch {
		case input.Body.FromSessionID != nil:
			sessionID, err := parseUUID(*input.Body.FromSessionID)
			if err != nil {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
			template, err = templates.FromSession(ctx, user.ID, sessionID, id, fields)
			if err != nil {
				return nil, serviceErrStatus(err)
			}
		case input.Body.FromListID != nil:
			listID, err := parseUUID(*input.Body.FromListID)
			if err != nil {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
			template, err = templates.FromList(ctx, user.ID, listID, id, fields)
			if err != nil {
				return nil, serviceErrStatus(err)
			}
		default:
			template, err = templates.Create(ctx, user.ID, id, fields)
			if err != nil {
				return nil, serviceErrStatus(err)
			}
		}
		return &struct{ Body templateBody }{Body: toTemplateBody(template)}, nil
	}, requireAuth(api, auth))

	huma.Get(api, "/practice-templates/{id}", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body templateBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		template, err := templates.Get(ctx, user.ID, id)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body templateBody }{Body: toTemplateBody(template)}, nil
	}, requireAuth(api, auth))

	huma.Patch(api, "/practice-templates/{id}", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			Name        string  `json:"name" minLength:"1"`
			Description *string `json:"description" doc:"Null clears it"`
			Icon        *string `json:"icon" doc:"Null clears it"`
		}
	}) (*struct{ Body templateBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		template, err := templates.Update(ctx, user.ID, id, service.TemplateFields{
			Name: input.Body.Name, Description: input.Body.Description, Icon: input.Body.Icon,
		})
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body templateBody }{Body: toTemplateBody(template)}, nil
	}, requireAuth(api, auth))

	// Deleting a template leaves the sessions stamped from it alone:
	// they keep their template_id, so per-template history outlives the
	// blueprint.
	huma.Put(api, "/practice-templates/{id}/constraints", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			Constraints *service.TrickConstraints `json:"constraints,omitempty"`
		}
	}) (*struct{ Body templateBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		template, err := templates.SetConstraints(ctx, user.ID, id, input.Body.Constraints)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body templateBody }{Body: toTemplateBody(template)}, nil
	}, requireAuth(api, auth))

	huma.Delete(api, "/practice-templates/{id}", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := templates.Delete(ctx, user.ID, id); err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))

	huma.Get(api, "/practice-templates/{id}/entries", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body []templateEntryBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		entries, err := templates.Entries(ctx, user.ID, id)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := make([]templateEntryBody, len(entries))
		for i, e := range entries {
			body[i] = toTemplateEntryBody(e)
		}
		return &struct{ Body []templateEntryBody }{Body: body}, nil
	}, requireAuth(api, auth))

	huma.Post(api, "/practice-templates/{id}/entries", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			ID      string   `json:"id" doc:"Client-generated UUIDv7"`
			Kind    string   `json:"kind" enum:"trick,note,review_slot" default:"trick"`
			TrickID *string  `json:"trickId,omitempty"`
			Note    *string  `json:"note,omitempty"`
			Bar     *barBody `json:"bar,omitempty" doc:"This entry's own bar; omit to use the trick's criterion"`
			Alarm   bool     `json:"alarm,omitempty" doc:"Only a total-duration bar can ring"`
		}
	}) (*struct{ Body templateEntryBody }, error) {
		user, _ := UserFromContext(ctx)
		templateID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		itemID, err := parseNewUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		entry := service.PlanEntry{
			Kind:  dbgen.PlanItemKind(input.Body.Kind),
			Note:  input.Body.Note,
			Bar:   input.Body.Bar.toBar(),
			Alarm: input.Body.Alarm,
		}
		if input.Body.TrickID != nil {
			trickID, err := parseUUID(*input.Body.TrickID)
			if err != nil {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
			entry.TrickID = &trickID
		}
		item, err := templates.AddEntry(ctx, user.ID, templateID, itemID, entry)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		view, err := templates.ViewEntry(ctx, user.ID, item)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body templateEntryBody }{Body: toTemplateEntryBody(view)}, nil
	}, requireAuth(api, auth))

	huma.Patch(api, "/practice-template-entries/{id}", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			Note  *string  `json:"note"`
			Bar   *barBody `json:"bar" doc:"Null clears the override, so the trick's criterion applies again"`
			Alarm bool     `json:"alarm,omitempty"`
		}
	}) (*struct{ Body templateEntryBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		item, err := templates.UpdateEntry(ctx, user.ID, id, input.Body.Note, input.Body.Bar.toBar(), input.Body.Alarm)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		view, err := templates.ViewEntry(ctx, user.ID, item)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body templateEntryBody }{Body: toTemplateEntryBody(view)}, nil
	}, requireAuth(api, auth))

	huma.Post(api, "/practice-template-entries/{id}/move", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			AfterID  *string `json:"afterId" doc:"The entry it goes after; null for the top"`
			BeforeID *string `json:"beforeId" doc:"The entry it goes before; null for the bottom"`
		}
	}) (*struct{ Body templateEntryBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		neighbour := func(raw *string) (*pgtype.UUID, error) {
			if raw == nil {
				return nil, nil
			}
			parsed, err := parseUUID(*raw)
			if err != nil {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
			return &parsed, nil
		}
		after, err := neighbour(input.Body.AfterID)
		if err != nil {
			return nil, err
		}
		before, err := neighbour(input.Body.BeforeID)
		if err != nil {
			return nil, err
		}
		item, err := templates.MoveEntry(ctx, user.ID, id, after, before)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		view, err := templates.ViewEntry(ctx, user.ID, item)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body templateEntryBody }{Body: toTemplateEntryBody(view)}, nil
	}, requireAuth(api, auth))

	huma.Delete(api, "/practice-template-entries/{id}", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := templates.RemoveEntry(ctx, user.ID, id); err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))

	// Running a template: it is stamped into a plan, which is then an
	// ordinary plan, editable before and during the session.
	huma.Post(api, "/practice-templates/{id}/plan", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			ID           string  `json:"id" doc:"Client-generated UUIDv7 for the plan"`
			ScheduledFor *string `json:"scheduledFor,omitempty" doc:"Local day YYYY-MM-DD; omit for the Up next queue, which must be free"`
		}
	}) (*struct{ Body planBody }, error) {
		user, _ := UserFromContext(ctx)
		templateID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		planID, err := parseNewUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		day, err := parseDay(input.Body.ScheduledFor)
		if err != nil {
			return nil, err
		}
		plan, err := templates.Stamp(ctx, user.ID, templateID, planID, day)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body planBody }{Body: toPlanBody(plan)}, nil
	}, requireAuth(api, auth))
}
