package web

import (
	"context"
	"time"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

// planBody is a session that has not started: a day it is meant for (or
// none, for the "Up next" queue), and what it means to do.
type planBody struct {
	ID string `json:"id"`
	// ScheduledFor is a local day, YYYY-MM-DD. Null is the "Up next"
	// queue, of which a user has exactly one.
	ScheduledFor *string                   `json:"scheduledFor"`
	Location     *string                   `json:"location"`
	Note         *string                   `json:"note"`
	TemplateID   *string                   `json:"templateId" doc:"The template this plan was stamped from, if any"`
	CreatedAt    string                    `json:"createdAt"`
	UpdatedAt    string                    `json:"updatedAt"`
	Constraints  *service.TrickConstraints `json:"constraints,omitempty" doc:"What the plan's suggestions keep to (#147); absent for none"`
}

func toPlanBody(s dbgen.PracticeSession) planBody {
	return planBody{
		ID:           pgUUID(s.ID),
		ScheduledFor: pgDateOptional(s.ScheduledFor),
		Location:     pgText(s.Location),
		Note:         pgText(s.Note),
		TemplateID:   pgUUIDOptional(s.TemplateID),
		CreatedAt:    pgTime(s.CreatedAt),
		UpdatedAt:    pgTime(s.UpdatedAt),
		Constraints:  toConstraints(s.Constraints),
	}
}

// barBody is the four columns that say what counts as having practiced a
// trick, shared by a plan entry's override and a trick's criterion.
type barBody struct {
	Metric     string  `json:"metric" enum:"catches,duration"`
	Stat       string  `json:"stat" enum:"best,mean,total,count" doc:"best/mean are how well it went; total/count are how much of it there was"`
	Comparator string  `json:"comparator" enum:"gte,lte" doc:"gte is a target to reach, lte a limit to stay under"`
	Target     float64 `json:"target" exclusiveMinimum:"0" doc:"Catches, or seconds for a duration bar"`
	Side       *string `json:"side,omitempty" enum:"left,right"`
}

func (b *barBody) toBar() *service.Bar {
	if b == nil {
		return nil
	}
	bar := &service.Bar{
		Metric:     dbgen.Metric(b.Metric),
		Stat:       dbgen.CriterionStat(b.Stat),
		Comparator: dbgen.Comparator(b.Comparator),
		Target:     b.Target,
	}
	if b.Side != nil {
		side := dbgen.HandSide(*b.Side)
		bar.Side = &side
	}
	return bar
}

func toBarBody(b *service.Bar) *barBody {
	if b == nil {
		return nil
	}
	body := &barBody{
		Metric:     string(b.Metric),
		Stat:       string(b.Stat),
		Comparator: string(b.Comparator),
		Target:     b.Target,
	}
	if b.Side != nil {
		side := string(*b.Side)
		body.Side = &side
	}
	return body
}

// planEntryBody is one entry of a plan with where the session stands
// against it.
type planEntryBody struct {
	ID      string  `json:"id"`
	Kind    string  `json:"kind" enum:"trick,note,review_slot"`
	TrickID *string `json:"trickId"`
	Note    *string `json:"note"`
	// Bar is the bar in force, whether the entry's own or the trick's.
	Bar          *barBody `json:"bar"`
	FromOverride bool     `json:"fromOverride" doc:"The bar is this entry's own, not the trick's criterion"`
	Alarm        bool     `json:"alarm" doc:"Ring when a duration gate's target is crossed"`
	// RingsAt is where the alarm sounds, in seconds, when there is one.
	RingsAt *float64 `json:"ringsAt"`
	// Achieved and Remaining are null when the entry has no bar.
	Achieved  *float64 `json:"achieved"`
	Remaining *float64 `json:"remaining" doc:"Left to reach a target, or left of a limit's budget"`
	IsLimit   *bool    `json:"isLimit" doc:"The bar is a budget to stay under rather than a target"`
	Breached  *bool    `json:"breached" doc:"A limit that has been crossed"`
	Done      bool     `json:"done" doc:"Ticked off: by hand, skipped, or its target reached"`

	CompletedAt *string `json:"completedAt"`
	SkippedAt   *string `json:"skippedAt"`
}

func toPlanEntryBody(v service.EntryView) planEntryBody {
	body := planEntryBody{
		ID:           pgUUID(v.Item.ID),
		Kind:         string(v.Item.Kind),
		TrickID:      pgUUIDOptional(v.Item.TrickID),
		Note:         pgText(v.Item.Note),
		Bar:          toBarBody(v.Bar),
		FromOverride: v.FromOverride,
		Alarm:        v.Item.Alarm,
		RingsAt:      v.RingsAt,
		Done:         v.Done,
		CompletedAt:  pgTimeOptional(v.Item.CompletedAt),
		SkippedAt:    pgTimeOptional(v.Item.SkippedAt),
	}
	if v.Progress != nil {
		p := *v.Progress
		body.Achieved, body.Remaining = &p.Achieved, &p.Remaining
		body.IsLimit, body.Breached = &p.Limit, &p.Breached
	}
	return body
}

// criterionBody is a trick's baseline bar.
type criterionBody struct {
	ID      string  `json:"id"`
	TrickID string  `json:"trickId"`
	Bar     barBody `json:"bar"`
}

func toCriterionBody(c dbgen.PracticeCriterion) criterionBody {
	body := criterionBody{
		ID:      pgUUID(c.ID),
		TrickID: pgUUID(c.TrickID),
		Bar: barBody{
			Metric:     string(c.Metric),
			Stat:       string(c.Stat),
			Comparator: string(c.Comparator),
			Target:     pgNumericOrZero(c.Target),
		},
	}
	body.Bar.Side = handSideOptional(c.Side)
	return body
}

// parseDay reads a YYYY-MM-DD day a plan is scheduled for.
func parseDay(s *string) (*time.Time, error) {
	if s == nil {
		return nil, nil
	}
	day, err := time.Parse(time.DateOnly, *s)
	if err != nil {
		return nil, huma.Error422UnprocessableEntity("scheduledFor must be a YYYY-MM-DD day")
	}
	return &day, nil
}

func registerPlanRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	tricks := service.NewTrickService(deps.Queries, deps.DB)
	plans := service.NewPlanService(deps.DB, deps.Queries, tricks)
	criteria := service.NewCriterionService(deps.Queries, tricks)

	huma.Get(api, "/practice-plans", func(ctx context.Context, _ *struct{}) (*struct{ Body []planBody }, error) {
		user, _ := UserFromContext(ctx)
		list, err := plans.List(ctx, user.ID)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := make([]planBody, len(list))
		for i, p := range list {
			body[i] = toPlanBody(p)
		}
		return &struct{ Body []planBody }{Body: body}, nil
	}, requireAuth(api, auth))

	// The "Up next" queue, made on first use. Its id is server-minted:
	// the caller asked for the queue, not to create a plan, so it has no
	// id of its own to offer (docs/adr/0002).
	huma.Get(api, "/practice-plans/up-next", func(ctx context.Context, _ *struct{}) (*struct{ Body planBody }, error) {
		user, _ := UserFromContext(ctx)
		plan, err := plans.UpNext(ctx, user.ID)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body planBody }{Body: toPlanBody(plan)}, nil
	}, requireAuth(api, auth))

	huma.Post(api, "/practice-plans", func(ctx context.Context, input *struct {
		Body struct {
			ID           string  `json:"id" doc:"Client-generated UUIDv7"`
			ScheduledFor *string `json:"scheduledFor,omitempty" doc:"Local day YYYY-MM-DD; omit for the Up next queue"`
			Location     *string `json:"location,omitempty"`
			Note         *string `json:"note,omitempty"`
		}
	}) (*struct{ Body planBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseNewUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		day, err := parseDay(input.Body.ScheduledFor)
		if err != nil {
			return nil, err
		}
		plan, err := plans.Create(ctx, user.ID, id, day, input.Body.Location, input.Body.Note)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body planBody }{Body: toPlanBody(plan)}, nil
	}, requireAuth(api, auth))

	huma.Patch(api, "/practice-plans/{id}", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			ScheduledFor *string `json:"scheduledFor" doc:"Local day YYYY-MM-DD; null moves the plan back to the Up next queue"`
		}
	}) (*struct{ Body planBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		day, err := parseDay(input.Body.ScheduledFor)
		if err != nil {
			return nil, err
		}
		plan, err := plans.Reschedule(ctx, user.ID, id, day)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body planBody }{Body: toPlanBody(plan)}, nil
	}, requireAuth(api, auth))

	// Running a plan: it becomes the active session, keeping its id and
	// its entries, so what was planned is what gets logged against.
	huma.Post(api, "/practice-plans/{id}/start", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			StartedAt string `json:"startedAt" doc:"RFC 3339, client-supplied like every other session time"`
		}
	}) (*struct{ Body practiceSessionBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		startedAt, err := parseTime(input.Body.StartedAt)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		session, err := plans.Start(ctx, user.ID, id, startedAt)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body practiceSessionBody }{Body: toPracticeSessionBody(session)}, nil
	}, requireAuth(api, auth))

	huma.Delete(api, "/practice-plans/{id}", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := plans.Delete(ctx, user.ID, id); err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))

	// The plan of any session, planned or running, with each entry's
	// progress recomputed from the logs. Not /practice-plans/{id}/entries
	// because a session stops being a plan the moment it starts, while
	// its entries carry on mattering.
	huma.Get(api, "/practice-sessions/{id}/plan", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body []planEntryBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		views, err := plans.Entries(ctx, user.ID, id)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := make([]planEntryBody, len(views))
		for i, v := range views {
			body[i] = toPlanEntryBody(v)
		}
		return &struct{ Body []planEntryBody }{Body: body}, nil
	}, requireAuth(api, auth))

	// Laying the plan out as a warmup, asked for rather than automatic:
	// an order the user has set by hand is not something to overwrite on
	// its own (docs/adr/0002).
	huma.Post(api, "/practice-sessions/{id}/plan/sort", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body []planEntryBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if _, err := plans.SortEntries(ctx, user.ID, id); err != nil {
			return nil, serviceErrStatus(err)
		}
		views, err := plans.Entries(ctx, user.ID, id)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := make([]planEntryBody, len(views))
		for i, v := range views {
			body[i] = toPlanEntryBody(v)
		}
		return &struct{ Body []planEntryBody }{Body: body}, nil
	}, requireAuth(api, auth))

	huma.Post(api, "/practice-sessions/{id}/plan", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			ID      string   `json:"id" doc:"Client-generated UUIDv7"`
			Kind    string   `json:"kind" enum:"trick,note,review_slot" default:"trick"`
			TrickID *string  `json:"trickId,omitempty"`
			Note    *string  `json:"note,omitempty"`
			Bar     *barBody `json:"bar,omitempty" doc:"This entry's own bar; omit to use the trick's criterion"`
			Alarm   bool     `json:"alarm,omitempty" doc:"Only a total-duration bar can ring"`
		}
	}) (*struct{ Body planEntryBody }, error) {
		user, _ := UserFromContext(ctx)
		planID, err := parseUUID(input.ID)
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
		item, err := plans.AddEntry(ctx, user.ID, planID, itemID, entry)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		view, err := plans.ViewEntry(ctx, user.ID, item)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body planEntryBody }{Body: toPlanEntryBody(view)}, nil
	}, requireAuth(api, auth))

	huma.Patch(api, "/practice-plan-entries/{id}", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			Note  *string  `json:"note"`
			Bar   *barBody `json:"bar" doc:"Null clears the override, so the trick's criterion applies again"`
			Alarm bool     `json:"alarm,omitempty"`
		}
	}) (*struct{ Body planEntryBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		item, err := plans.UpdateEntry(ctx, user.ID, id, input.Body.Note, input.Body.Bar.toBar(), input.Body.Alarm)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		view, err := plans.ViewEntry(ctx, user.ID, item)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body planEntryBody }{Body: toPlanEntryBody(view)}, nil
	}, requireAuth(api, auth))

	huma.Post(api, "/practice-plan-entries/{id}/move", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			AfterID  *string `json:"afterId" doc:"The entry it goes after; null for the top of the plan"`
			BeforeID *string `json:"beforeId" doc:"The entry it goes before; null for the bottom"`
		}
	}) (*struct{ Body planEntryBody }, error) {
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
		item, err := plans.MoveEntry(ctx, user.ID, id, after, before)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		view, err := plans.ViewEntry(ctx, user.ID, item)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body planEntryBody }{Body: toPlanEntryBody(view)}, nil
	}, requireAuth(api, auth))

	// Ticking an entry off by hand, or setting it aside. A trick entry
	// usually needs neither: its bar reads the session's logs.
	huma.Post(api, "/practice-plan-entries/{id}/state", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			CompletedAt *string `json:"completedAt" doc:"RFC 3339, or null to un-tick"`
			SkippedAt   *string `json:"skippedAt" doc:"RFC 3339, or null to un-skip"`
		}
	}) (*struct{ Body planEntryBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		completed, err := parseOptionalTime(input.Body.CompletedAt)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		skipped, err := parseOptionalTime(input.Body.SkippedAt)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		item, err := plans.SetEntryState(ctx, user.ID, id, completed, skipped)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		view, err := plans.ViewEntry(ctx, user.ID, item)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body planEntryBody }{Body: toPlanEntryBody(view)}, nil
	}, requireAuth(api, auth))

	huma.Delete(api, "/practice-plan-entries/{id}", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := plans.RemoveEntry(ctx, user.ID, id); err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))

	registerCriterionRoutes(api, auth, criteria)
}

func registerCriterionRoutes(api huma.API, auth *service.AuthService, criteria *service.CriterionService) {
	huma.Get(api, "/practice-criteria", func(ctx context.Context, _ *struct{}) (*struct{ Body []criterionBody }, error) {
		user, _ := UserFromContext(ctx)
		list, err := criteria.List(ctx, user.ID)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := make([]criterionBody, len(list))
		for i, c := range list {
			body[i] = toCriterionBody(c)
		}
		return &struct{ Body []criterionBody }{Body: body}, nil
	}, requireAuth(api, auth))

	huma.Get(api, "/tricks/{id}/criterion", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body criterionBody }, error) {
		user, _ := UserFromContext(ctx)
		trickID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		c, err := criteria.Get(ctx, user.ID, trickID)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body criterionBody }{Body: toCriterionBody(c)}, nil
	}, requireAuth(api, auth))

	huma.Put(api, "/tricks/{id}/criterion", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			ID  string  `json:"id" doc:"Client-generated UUIDv7, used when the bar is new"`
			Bar barBody `json:"bar"`
		}
	}) (*struct{ Body criterionBody }, error) {
		user, _ := UserFromContext(ctx)
		trickID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		id, err := parseNewUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		c, err := criteria.Set(ctx, user.ID, id, trickID, *input.Body.Bar.toBar())
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body criterionBody }{Body: toCriterionBody(c)}, nil
	}, requireAuth(api, auth))

	huma.Delete(api, "/tricks/{id}/criterion", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		trickID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := criteria.Delete(ctx, user.ID, trickID); err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))

	// What the bar would be if the user accepted one, read from their
	// own logs. Never stored until they do.
	huma.Get(api, "/tricks/{id}/criterion/suggestion", func(ctx context.Context, input *struct {
		ID string `path:"id"`
		// Not a *string: huma rejects pointer query parameters, so an
		// empty value is how "both hands" arrives.
		Side string `query:"side" enum:",left,right" doc:"Suggest for one hand only; empty for both"`
	}) (*struct {
		Body struct {
			Bar      *barBody `json:"bar" doc:"Null when there is too little logged to suggest one"`
			Sessions int64    `json:"sessions" doc:"How many sessions the suggestion is read from"`
			Best     *float64 `json:"best" doc:"The user's best ever, for context"`
			Typical  *float64 `json:"typical" doc:"The median of their per-session bests"`
		}
	}, error) {
		user, _ := UserFromContext(ctx)
		trickID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		var side *dbgen.HandSide
		if input.Side != "" {
			s := dbgen.HandSide(input.Side)
			side = &s
		}
		suggestion, err := criteria.Suggest(ctx, user.ID, trickID, side)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		out := &struct {
			Body struct {
				Bar      *barBody `json:"bar" doc:"Null when there is too little logged to suggest one"`
				Sessions int64    `json:"sessions" doc:"How many sessions the suggestion is read from"`
				Best     *float64 `json:"best" doc:"The user's best ever, for context"`
				Typical  *float64 `json:"typical" doc:"The median of their per-session bests"`
			}
		}{}
		if suggestion != nil {
			bar := suggestion.Bar
			out.Body.Bar = toBarBody(&bar)
			out.Body.Sessions = suggestion.Sessions
			out.Body.Best, out.Body.Typical = &suggestion.Best, &suggestion.Typical
		}
		return out, nil
	}, requireAuth(api, auth))
}
