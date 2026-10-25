package web

import (
	"context"
	"time"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
)

// reviewScheduleBody is when a trick comes back around and how the
// algorithm currently rates it.
type reviewScheduleBody struct {
	DueAt string `json:"dueAt"`
	// IntervalDays and Ease are null for a trick that only carries a
	// snooze: that sets a due date without claiming to know an interval.
	IntervalDays   *int32   `json:"intervalDays"`
	Ease           *float64 `json:"ease"`
	Lapses         int32    `json:"lapses"`
	OptedOut       bool     `json:"optedOut" doc:"The user took this trick out of review"`
	LastReviewedAt *string  `json:"lastReviewedAt"`
}

// reviewEventBody is one grading, with the schedule it produced, so the
// history stays readable after the algorithm is tuned.
type reviewEventBody struct {
	ID        string  `json:"id"`
	GradedAt  string  `json:"gradedAt"`
	Grade     string  `json:"grade" enum:"fail,hard,good,easy"`
	Source    string  `json:"source" enum:"derived,manual" doc:"Read from the session's logs, or given by hand"`
	SessionID *string `json:"sessionId"`
	LogID     *string `json:"logId"`
	// Achieved and Target are what the grade was read from, null for a
	// manual grade.
	Achieved          *float64 `json:"achieved"`
	Target            *float64 `json:"target"`
	IntervalDaysAfter int32    `json:"intervalDaysAfter"`
	EaseAfter         float64  `json:"easeAfter"`
	DueAtAfter        string   `json:"dueAtAfter"`
}

// reviewBody is the trick page's review section: the schedule and the
// gradings behind it.
type reviewBody struct {
	TrickID string `json:"trickId"`
	// Schedule is null for a trick that has never been graded or
	// snoozed, which is the normal state for most tricks.
	Schedule      *reviewScheduleBody `json:"schedule"`
	History       []reviewEventBody   `json:"history" doc:"The latest gradings, newest first"`
	TotalGradings int64               `json:"totalGradings" doc:"How many gradings there are in all"`
}

func toReviewBody(trickID string, r service.Review) reviewBody {
	body := reviewBody{TrickID: trickID, History: make([]reviewEventBody, len(r.Events)), TotalGradings: r.TotalEvents}
	if s := r.Schedule; s != nil {
		body.Schedule = &reviewScheduleBody{
			DueAt:          pgTime(s.DueAt),
			IntervalDays:   pgInt4Optional(s.IntervalDays),
			Ease:           pgNumeric(s.Ease),
			Lapses:         s.Lapses,
			OptedOut:       s.OptedOut,
			LastReviewedAt: pgTimeOptional(s.LastReviewedAt),
		}
	}
	for i, e := range r.Events {
		body.History[i] = reviewEventBody{
			ID:                pgUUID(e.ID),
			GradedAt:          pgTime(e.GradedAt),
			Grade:             string(e.Grade),
			Source:            string(e.Source),
			SessionID:         pgUUIDOptional(e.SessionID),
			LogID:             pgUUIDOptional(e.LogID),
			Achieved:          pgNumeric(e.Achieved),
			Target:            pgNumeric(e.Target),
			IntervalDaysAfter: e.IntervalDaysAfter,
			EaseAfter:         pgNumericOrZero(e.EaseAfter),
			DueAtAfter:        pgTime(e.DueAtAfter),
		}
	}
	return body
}

// dueTrickBody is a trick whose review has come around.
type dueTrickBody struct {
	Trick          trickBody `json:"trick"`
	DueAt          string    `json:"dueAt"`
	IntervalDays   *int32    `json:"intervalDays"`
	Ease           *float64  `json:"ease"`
	Lapses         int32     `json:"lapses"`
	LastReviewedAt *string   `json:"lastReviewedAt"`
}

func registerReviewRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	tricks := service.NewTrickService(deps.Queries, deps.DB)
	plans := service.NewPlanService(deps.DB, deps.Queries, tricks)
	reviews := service.NewReviewService(deps.DB, deps.Queries, tricks)
	sessions := service.NewPracticeSessionService(deps.Queries)

	// The review queue (#84): tricks with a schedule that has come due.
	// Tricks that have never been graded have no schedule to be due on
	// and come from /tricks/least-recent, the staleness tier of the same
	// list.
	huma.Get(api, "/practice-reviews/due", func(ctx context.Context, input *struct {
		Limit     int32  `query:"limit" default:"10" minimum:"1" maximum:"200"`
		SessionID string `query:"sessionId" doc:"Keep to this practice session's training constraints, if it has any"`
	}) (*struct{ Body []dueTrickBody }, error) {
		user, _ := UserFromContext(ctx)
		constraints, err := sessionConstraints(ctx, sessions, user.ID, input.SessionID)
		if err != nil {
			return nil, err
		}
		rows, err := reviews.DueConstrained(ctx, user.ID, time.Now(), input.Limit, constraints)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		list := make([]dbgen.Trick, len(rows))
		for i, r := range rows {
			list[i] = r.Trick
		}
		views, err := tricks.Views(ctx, list)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to load the review queue", err)
		}
		body := make([]dueTrickBody, len(rows))
		for i, r := range rows {
			body[i] = dueTrickBody{
				Trick:          toTrickBody(views[i], user.ID),
				DueAt:          pgTime(r.DueAt),
				IntervalDays:   pgInt4Optional(r.IntervalDays),
				Ease:           pgNumeric(r.Ease),
				Lapses:         r.Lapses,
				LastReviewedAt: pgTimeOptional(r.LastReviewedAt),
			}
		}
		return &struct{ Body []dueTrickBody }{Body: body}, nil
	}, requireAuth(api, auth))

	// A schedule that cannot be examined is impossible to trust, so the
	// trick page gets the whole of it: the state, the history, and what
	// each grade was read from (docs/adr/0002).
	huma.Get(api, "/tricks/{id}/review", func(ctx context.Context, input *struct {
		ID      string `path:"id"`
		History int32  `query:"history" default:"20" minimum:"0" maximum:"200" doc:"How many gradings to return"`
	}) (*struct{ Body reviewBody }, error) {
		user, _ := UserFromContext(ctx)
		trickID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		review, err := reviews.Get(ctx, user.ID, trickID, input.History)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body reviewBody }{Body: toReviewBody(input.ID, review)}, nil
	}, requireAuth(api, auth))

	// Grading by hand: for a trick with no criterion to read a grade
	// from, and for a user who disagrees with the derived one.
	huma.Post(api, "/tricks/{id}/review/grade", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			ID    string `json:"id" doc:"Client-generated UUIDv7 for the grading"`
			Grade string `json:"grade" enum:"fail,hard,good,easy"`
		}
	}) (*struct{ Body reviewBody }, error) {
		user, _ := UserFromContext(ctx)
		trickID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		eventID, err := parseNewUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		review, err := reviews.Grade(ctx, user.ID, trickID, eventID, dbgen.ReviewGrade(input.Body.Grade))
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body reviewBody }{Body: toReviewBody(input.ID, review)}, nil
	}, requireAuth(api, auth))

	// Opting a trick out of review, and back in. Not a tag: what a user
	// reviews is theirs, not a property of the pattern.
	huma.Put(api, "/tricks/{id}/review/opt-out", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			OptedOut bool `json:"optedOut"`
		}
	}) (*struct{ Body reviewBody }, error) {
		user, _ := UserFromContext(ctx)
		trickID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		review, err := reviews.SetOptedOut(ctx, user.ID, trickID, input.Body.OptedOut)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body reviewBody }{Body: toReviewBody(input.ID, review)}, nil
	}, requireAuth(api, auth))

	// Filling a plan's review slots from the queue: the scheduler
	// feeding the plan, asked for rather than automatic.
	huma.Post(api, "/practice-sessions/{id}/plan/fill-review-slots", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body []planEntryBody }, error) {
		user, _ := UserFromContext(ctx)
		sessionID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		filled, err := reviews.FillReviewSlots(ctx, user.ID, sessionID)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := make([]planEntryBody, len(filled))
		for i, item := range filled {
			view, err := plans.ViewEntry(ctx, user.ID, item)
			if err != nil {
				return nil, serviceErrStatus(err)
			}
			body[i] = toPlanEntryBody(view)
		}
		return &struct{ Body []planEntryBody }{Body: body}, nil
	}, requireAuth(api, auth))
}
