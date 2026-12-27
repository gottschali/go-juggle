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

// planBody is a session that has not started: a day it is meant for (or
// none, for the "Up next" queue), and what it means to do.
type planBody struct {
	ID ID `json:"id"`
	// ScheduledFor is a local day, YYYY-MM-DD. Null is the "Up next"
	// queue, of which a user has exactly one.
	ScheduledFor *string                   `json:"scheduledFor"`
	Location     *string                   `json:"location"`
	Note         *string                   `json:"note"`
	TemplateID   ID                        `json:"templateId" nullable:"true" doc:"The template this plan was stamped from, if any"`
	CreatedAt    Time                      `json:"createdAt"`
	UpdatedAt    Time                      `json:"updatedAt"`
	Constraints  *service.TrickConstraints `json:"constraints,omitempty" doc:"What the plan's suggestions keep to; absent for none"`
}

// planWatchBody is where a plan stands with the watch.
type planWatchBody struct {
	SentAt    Time `json:"sentAt" nullable:"true" doc:"When it was sent to the watch, null for not at all"`
	FetchedAt Time `json:"fetchedAt" nullable:"true" doc:"When a watch last asked for it, null for not yet"`
	Changed   bool `json:"changed" doc:"The plan changed since the watch asked for it"`
}

var respondPlanWatch = render(func(s service.WatchState) planWatchBody {
	return planWatchBody{SentAt: Time(s.SentAt), FetchedAt: Time(s.FetchedAt), Changed: s.Changed}
})

func toPlanBody(s dbgen.PracticeSession) planBody {
	return planBody{
		ID:           ID(s.ID),
		ScheduledFor: pgDateOptional(s.ScheduledFor),
		Location:     pgText(s.Location),
		Note:         pgText(s.Note),
		TemplateID:   ID(s.TemplateID),
		CreatedAt:    Time(s.CreatedAt),
		UpdatedAt:    Time(s.UpdatedAt),
		Constraints:  toConstraints(s.Constraints),
	}
}

var respondPlan = render(toPlanBody)

// barBody is the four columns that say what counts as having practiced a
// trick, shared by a plan entry's override and a trick's criterion.
type barBody struct {
	Metric     string  `json:"metric" enum:"catches,duration"`
	Stat       string  `json:"stat" enum:"best,mean,total,count" doc:"best/mean are how well it went; total/count are how much of it there was"`
	Comparator string  `json:"comparator" enum:"gte,lte" doc:"gte is a target to reach, lte a limit to stay under"`
	Target     float64 `json:"target" exclusiveMinimum:"0" doc:"Catches, or seconds for a duration bar"`
	Side       *string `json:"side,omitempty" enum:"left,right,both" doc:"Both requires each hand separately; omit to count all logs"`
	Prop       *string `json:"prop,omitempty" enum:"balls,clubs,rings,diabolo,poi,hoop,bounce,plates,other" doc:"Only the logs that count as this prop count; omit to count all logs"`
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
	if b.Prop != nil {
		prop := dbgen.PropKind(*b.Prop)
		bar.Prop = &prop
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
	if b.Prop != nil {
		prop := string(*b.Prop)
		body.Prop = &prop
	}
	return body
}

// planEntryBody is one entry of a plan with where the session stands
// against it.
type planEntryBody struct {
	Trick   *trickBody `json:"trick,omitempty"`
	ID      ID         `json:"id"`
	Kind    string     `json:"kind" enum:"trick,note,review_slot"`
	TrickID ID         `json:"trickId" nullable:"true"`
	Note    *string    `json:"note"`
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
	// Pyramid is the entry's pyramid, null for none.
	Pyramid *service.PyramidSettings `json:"pyramid"`

	CompletedAt Time `json:"completedAt" nullable:"true"`
	SkippedAt   Time `json:"skippedAt" nullable:"true"`
}

func toPlanEntryBody(v service.EntryView) planEntryBody {
	body := planEntryBody{
		ID:           ID(v.Item.ID),
		Kind:         string(v.Item.Kind),
		TrickID:      ID(v.Item.TrickID),
		Note:         pgText(v.Item.Note),
		Bar:          toBarBody(v.Bar),
		FromOverride: v.FromOverride,
		Alarm:        v.Item.Alarm,
		RingsAt:      v.RingsAt,
		Done:         v.Done,
		CompletedAt:  Time(v.Item.CompletedAt),
		SkippedAt:    Time(v.Item.SkippedAt),
		Pyramid:      toPyramid(v.Item.Pyramid),
	}
	if v.Progress != nil {
		p := *v.Progress
		body.Achieved, body.Remaining = &p.Achieved, &p.Remaining
		body.IsLimit, body.Breached = &p.Limit, &p.Breached
	}
	if v.Trick != nil {
		body.Trick = new(toTrickBody(*v.Trick, v.Viewer))
	}
	return body
}

var respondPlanEntries = renderAll(toPlanEntryBody)

func toPyramid(raw []byte) *service.PyramidSettings {
	p, err := service.ParsePyramid(raw)
	if err != nil {
		return nil
	}
	return p
}

// newEntryBody is an entry to add to a plan or a template.
type newEntryBody struct {
	ID      NewID    `json:"id"`
	Kind    string   `json:"kind" enum:"trick,note,review_slot" default:"trick"`
	TrickID *ID      `json:"trickId,omitempty"`
	Note    *string  `json:"note,omitempty"`
	Bar     *barBody `json:"bar,omitempty" doc:"This entry's own bar; omit to use the trick's criterion"`
	Alarm   bool     `json:"alarm,omitempty" doc:"Only a total-duration bar can ring"`
	// Pyramid sets the entry up as a pyramid: only a trick entry.
	Pyramid *service.PyramidSettings `json:"pyramid,omitempty"`
}

func (b newEntryBody) entry() service.PlanEntry {
	return service.PlanEntry{
		Kind:    dbgen.PlanItemKind(b.Kind),
		TrickID: (*pgtype.UUID)(b.TrickID),
		Note:    b.Note,
		Bar:     b.Bar.toBar(),
		Alarm:   b.Alarm,
		Pyramid: b.Pyramid,
	}
}

// entryUpdateBody is what can change about a plan's or a template's entry.
type entryUpdateBody struct {
	Note  *string  `json:"note"`
	Bar   *barBody `json:"bar" doc:"Null clears the override, so the trick's criterion applies again"`
	Alarm bool     `json:"alarm,omitempty"`
}

// entryMoveBody is where a plan's or a template's entry goes.
type entryMoveBody struct {
	AfterID  *ID `json:"afterId" nullable:"true" doc:"The entry it goes after; null for the top"`
	BeforeID *ID `json:"beforeId" nullable:"true" doc:"The entry it goes before; null for the bottom"`
}

// criterionBody is a trick's baseline bar.
type criterionBody struct {
	ID      ID      `json:"id"`
	TrickID ID      `json:"trickId"`
	Bar     barBody `json:"bar"`
}

func toCriterionBody(c dbgen.PracticeCriterion) criterionBody {
	body := criterionBody{
		ID:      ID(c.ID),
		TrickID: ID(c.TrickID),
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

var respondCriterion = render(toCriterionBody)

// criterionSuggestionBody is the bar a trick's logs suggest.
type criterionSuggestionBody struct {
	Bar      *barBody `json:"bar" doc:"Null when there is too little logged to suggest one"`
	Sessions int64    `json:"sessions" doc:"How many sessions the suggestion is read from"`
	Best     *float64 `json:"best" doc:"The user's best ever, for context"`
	Typical  *float64 `json:"typical" doc:"The median of their per-session bests"`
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

// planService is what the plan routes need of service.PlanService.
type planService interface {
	List(ctx context.Context, owner pgtype.UUID) ([]dbgen.PracticeSession, error)
	UpNext(ctx context.Context, owner pgtype.UUID) (dbgen.PracticeSession, error)
	Create(ctx context.Context, owner, id pgtype.UUID, scheduledFor *time.Time, location, note *string) (dbgen.PracticeSession, error)
	Reschedule(ctx context.Context, owner, id pgtype.UUID, scheduledFor *time.Time) (dbgen.PracticeSession, error)
	Start(ctx context.Context, owner, id pgtype.UUID, startedAt time.Time) (dbgen.PracticeSession, error)
	Delete(ctx context.Context, owner, id pgtype.UUID) error
	Entries(ctx context.Context, owner, sessionID pgtype.UUID) ([]service.EntryView, error)
	SortEntries(ctx context.Context, owner, sessionID pgtype.UUID) ([]dbgen.PlanItem, error)
	AddEntry(ctx context.Context, owner, planID, itemID pgtype.UUID, e service.PlanEntry) (dbgen.PlanItem, error)
	UpdateEntry(ctx context.Context, owner, itemID pgtype.UUID, note *string, bar *service.Bar, alarm bool) (dbgen.PlanItem, error)
	MoveEntry(ctx context.Context, owner, itemID pgtype.UUID, after, before *pgtype.UUID) (dbgen.PlanItem, error)
	SetEntryState(ctx context.Context, owner, itemID pgtype.UUID, completed, skipped *time.Time) (dbgen.PlanItem, error)
	RemoveEntry(ctx context.Context, owner, itemID pgtype.UUID) error
	SetEntryPyramid(ctx context.Context, owner, itemID pgtype.UUID, p *service.PyramidSettings) (dbgen.PlanItem, error)
	ViewEntry(ctx context.Context, owner pgtype.UUID, item dbgen.PlanItem) (service.EntryView, error)
	SendToWatch(ctx context.Context, owner, id pgtype.UUID, send bool) (service.WatchState, error)
	WatchState(ctx context.Context, owner, id pgtype.UUID) (service.WatchState, error)
}

func registerPlanRoutes(api huma.API, plans planService, criteria criterionService, auth authenticator) {
	registerCriterionRoutes(tagged(api, "Criteria"), auth, criteria)
	api = tagged(api, "Plans")

	// respondEntry renders an entry a service call returned, with where
	// the session stands against it.
	respondEntry := func(ctx context.Context, user pgtype.UUID, item dbgen.PlanItem, err error) (*output[planEntryBody], error) {
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return render(toPlanEntryBody)(plans.ViewEntry(ctx, user, item))
	}

	huma.Register(api, huma.Operation{
		OperationID: "list-practice-plans",
		Method:      http.MethodGet,
		Path:        "/practice-plans",
		Summary:     "List the user's plans",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*output[[]planBody], error) {
		return renderAll(toPlanBody)(plans.List(ctx, currentUser(ctx).ID))
	})

	// The "Up next" queue, made on first use. Its id is server-minted:
	// the caller asked for the queue, not to create a plan, so it has no
	// id of its own to offer.
	huma.Register(api, huma.Operation{
		OperationID: "get-up-next-plan",
		Method:      http.MethodGet,
		Path:        "/practice-plans/up-next",
		Summary:     "Get the Up next queue",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*output[planBody], error) {
		return respondPlan(plans.UpNext(ctx, currentUser(ctx).ID))
	})

	huma.Register(api, huma.Operation{
		OperationID:   "create-practice-plan",
		Method:        http.MethodPost,
		Path:          "/practice-plans",
		Summary:       "Plan a session",
		DefaultStatus: http.StatusCreated,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Body struct {
			ID           NewID   `json:"id"`
			ScheduledFor *string `json:"scheduledFor,omitempty" format:"date" doc:"Local day YYYY-MM-DD; omit for the Up next queue"`
			Location     *string `json:"location,omitempty"`
			Note         *string `json:"note,omitempty"`
		}
	}) (*output[planBody], error) {
		day, err := parseDay(input.Body.ScheduledFor)
		if err != nil {
			return nil, err
		}
		return respondPlan(plans.Create(ctx, currentUser(ctx).ID, input.Body.ID.UUID(), day, input.Body.Location, input.Body.Note))
	})

	huma.Register(api, huma.Operation{
		OperationID: "reschedule-practice-plan",
		Method:      http.MethodPatch,
		Path:        "/practice-plans/{id}",
		Summary:     "Move a plan to another day",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			ScheduledFor *string `json:"scheduledFor" format:"date" doc:"Local day YYYY-MM-DD; null moves the plan back to the Up next queue"`
		}
	}) (*output[planBody], error) {
		day, err := parseDay(input.Body.ScheduledFor)
		if err != nil {
			return nil, err
		}
		return respondPlan(plans.Reschedule(ctx, currentUser(ctx).ID, input.ID.UUID(), day))
	})

	// Running a plan: it becomes the active session, keeping its id and
	// its entries, so what was planned is what gets logged against.
	huma.Register(api, huma.Operation{
		OperationID: "start-practice-plan",
		Method:      http.MethodPost,
		Path:        "/practice-plans/{id}/start",
		Summary:     "Start a planned session",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			StartedAt time.Time `json:"startedAt" doc:"Client-supplied like every other session time"`
		}
	}) (*output[practiceSessionBody], error) {
		return respondSession(plans.Start(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.StartedAt))
	})

	huma.Register(api, huma.Operation{
		OperationID: "delete-practice-plan",
		Method:      http.MethodDelete,
		Path:        "/practice-plans/{id}",
		Summary:     "Delete a plan",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*struct{}, error) {
		return done(plans.Delete(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	// A watch cannot be pushed to: a plan waits here until its app opens.
	huma.Register(api, huma.Operation{
		OperationID: "get-plan-watch-state",
		Method:      http.MethodGet,
		Path:        "/practice-plans/{id}/watch",
		Summary:     "Say whether a plan was sent to the watch and fetched",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[planWatchBody], error) {
		return respondPlanWatch(plans.WatchState(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "send-plan-to-watch",
		Method:      http.MethodPut,
		Path:        "/practice-plans/{id}/watch",
		Summary:     "Send a plan to the watch, or take it back",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			Send bool `json:"send"`
		}
	}) (*output[planWatchBody], error) {
		return respondPlanWatch(plans.SendToWatch(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.Send))
	})

	// The plan of any session, planned or running, with each entry's
	// progress recomputed from the logs. Not /practice-plans/{id}/entries
	// because a session stops being a plan the moment it starts, while
	// its entries carry on mattering.
	huma.Register(api, huma.Operation{
		OperationID: "list-plan-entries",
		Method:      http.MethodGet,
		Path:        "/practice-sessions/{id}/plan",
		Summary:     "List a session's plan, with its progress",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[[]planEntryBody], error) {
		return respondPlanEntries(plans.Entries(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	// Laying the plan out as a warmup, asked for rather than automatic:
	// an order the user has set by hand is not something to overwrite on
	// its own.
	huma.Register(api, huma.Operation{
		OperationID: "sort-plan-entries",
		Method:      http.MethodPost,
		Path:        "/practice-sessions/{id}/plan/sort",
		Summary:     "Order a session's plan as a warmup",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[[]planEntryBody], error) {
		user := currentUser(ctx)
		if _, err := plans.SortEntries(ctx, user.ID, input.ID.UUID()); err != nil {
			return nil, serviceErrStatus(err)
		}
		return respondPlanEntries(plans.Entries(ctx, user.ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID:   "add-plan-entry",
		Method:        http.MethodPost,
		Path:          "/practice-sessions/{id}/plan",
		Summary:       "Add an entry to a session's plan",
		DefaultStatus: http.StatusCreated,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body newEntryBody
	}) (*output[planEntryBody], error) {
		user := currentUser(ctx)
		item, err := plans.AddEntry(ctx, user.ID, input.ID.UUID(), input.Body.ID.UUID(), input.Body.entry())
		return respondEntry(ctx, user.ID, item, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "update-plan-entry",
		Method:      http.MethodPatch,
		Path:        "/practice-plan-entries/{id}",
		Summary:     "Change a plan entry",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body entryUpdateBody
	}) (*output[planEntryBody], error) {
		user := currentUser(ctx)
		item, err := plans.UpdateEntry(ctx, user.ID, input.ID.UUID(), input.Body.Note, input.Body.Bar.toBar(), input.Body.Alarm)
		return respondEntry(ctx, user.ID, item, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "move-plan-entry",
		Method:      http.MethodPost,
		Path:        "/practice-plan-entries/{id}/move",
		Summary:     "Move a plan entry between two others",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body entryMoveBody
	}) (*output[planEntryBody], error) {
		user := currentUser(ctx)
		item, err := plans.MoveEntry(ctx, user.ID, input.ID.UUID(), (*pgtype.UUID)(input.Body.AfterID), (*pgtype.UUID)(input.Body.BeforeID))
		return respondEntry(ctx, user.ID, item, err)
	})

	// Ticking an entry off by hand, or setting it aside. A trick entry
	// usually needs neither: its bar reads the session's logs.
	huma.Register(api, huma.Operation{
		OperationID: "set-plan-entry-state",
		Method:      http.MethodPost,
		Path:        "/practice-plan-entries/{id}/state",
		Summary:     "Tick off or skip a plan entry",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			CompletedAt *time.Time `json:"completedAt" doc:"Null to un-tick"`
			SkippedAt   *time.Time `json:"skippedAt" doc:"Null to un-skip"`
		}
	}) (*output[planEntryBody], error) {
		user := currentUser(ctx)
		item, err := plans.SetEntryState(ctx, user.ID, input.ID.UUID(), input.Body.CompletedAt, input.Body.SkippedAt)
		return respondEntry(ctx, user.ID, item, err)
	})

	// A trick entry practised as a pyramid: set up with the expert
	// settings it keeps (an empty body takes every default), or taken away.
	huma.Register(api, huma.Operation{
		OperationID: "set-plan-entry-pyramid",
		Method:      http.MethodPut,
		Path:        "/practice-plan-entries/{id}/pyramid",
		Summary:     "Practise a plan entry as a pyramid",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body service.PyramidSettings
	}) (*output[planEntryBody], error) {
		user := currentUser(ctx)
		item, err := plans.SetEntryPyramid(ctx, user.ID, input.ID.UUID(), &input.Body)
		return respondEntry(ctx, user.ID, item, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "delete-plan-entry-pyramid",
		Method:      http.MethodDelete,
		Path:        "/practice-plan-entries/{id}/pyramid",
		Summary:     "Stop practising a plan entry as a pyramid",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[planEntryBody], error) {
		user := currentUser(ctx)
		item, err := plans.SetEntryPyramid(ctx, user.ID, input.ID.UUID(), nil)
		return respondEntry(ctx, user.ID, item, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "delete-plan-entry",
		Method:      http.MethodDelete,
		Path:        "/practice-plan-entries/{id}",
		Summary:     "Remove an entry from a plan",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*struct{}, error) {
		return done(plans.RemoveEntry(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})
}

// criterionService is what the criterion routes need of
// service.CriterionService.
type criterionService interface {
	Set(ctx context.Context, owner, id, trickID pgtype.UUID, bar service.Bar) (dbgen.PracticeCriterion, error)
	Get(ctx context.Context, owner, trickID pgtype.UUID) (dbgen.PracticeCriterion, error)
	List(ctx context.Context, owner pgtype.UUID) ([]dbgen.PracticeCriterion, error)
	Delete(ctx context.Context, owner, trickID pgtype.UUID) error
	Suggest(ctx context.Context, owner, trickID pgtype.UUID, side *dbgen.HandSide) (*service.Suggestion, error)
}

func registerCriterionRoutes(api huma.API, auth authenticator, criteria criterionService) {
	huma.Register(api, huma.Operation{
		OperationID: "list-practice-criteria",
		Method:      http.MethodGet,
		Path:        "/practice-criteria",
		Summary:     "List the user's practice criteria",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*output[[]criterionBody], error) {
		return renderAll(toCriterionBody)(criteria.List(ctx, currentUser(ctx).ID))
	})

	huma.Register(api, huma.Operation{
		OperationID: "get-trick-criterion",
		Method:      http.MethodGet,
		Path:        "/tricks/{id}/criterion",
		Summary:     "Get a trick's practice criterion",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[criterionBody], error) {
		return respondCriterion(criteria.Get(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "set-trick-criterion",
		Method:      http.MethodPut,
		Path:        "/tricks/{id}/criterion",
		Summary:     "Set a trick's practice criterion",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			ID  NewID   `json:"id" doc:"Client-generated UUIDv7, used when the bar is new"`
			Bar barBody `json:"bar"`
		}
	}) (*output[criterionBody], error) {
		return respondCriterion(criteria.Set(ctx, currentUser(ctx).ID, input.Body.ID.UUID(), input.ID.UUID(), *input.Body.Bar.toBar()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "delete-trick-criterion",
		Method:      http.MethodDelete,
		Path:        "/tricks/{id}/criterion",
		Summary:     "Remove a trick's practice criterion",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*struct{}, error) {
		return done(criteria.Delete(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	// What the bar would be if the user accepted one, read from their
	// own logs. Never stored until they do.
	huma.Register(api, huma.Operation{
		OperationID: "suggest-trick-criterion",
		Method:      http.MethodGet,
		Path:        "/tricks/{id}/criterion/suggestion",
		Summary:     "Suggest a criterion from the user's logs",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID ID `path:"id"`
		// Not a *string: huma rejects pointer query parameters, so an
		// empty value is how "both hands" arrives.
		Side string `query:"side" enum:",left,right" doc:"Suggest for one hand only; empty for both"`
	}) (*output[criterionSuggestionBody], error) {
		var side *dbgen.HandSide
		if input.Side != "" {
			s := dbgen.HandSide(input.Side)
			side = &s
		}
		suggestion, err := criteria.Suggest(ctx, currentUser(ctx).ID, input.ID.UUID(), side)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		var body criterionSuggestionBody
		if suggestion != nil {
			bar := suggestion.Bar
			body.Bar = toBarBody(&bar)
			body.Sessions = suggestion.Sessions
			body.Best, body.Typical = &suggestion.Best, &suggestion.Typical
		}
		return respond(body), nil
	})
}
