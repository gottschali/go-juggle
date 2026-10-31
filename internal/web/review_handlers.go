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

// reviewScheduleBody is when a trick comes back around and how the
// algorithm currently rates it.
type reviewScheduleBody struct {
	DueAt Time `json:"dueAt"`
	// IntervalDays and Ease are null for a trick that only carries a
	// snooze: that sets a due date without claiming to know an interval.
	IntervalDays   *int32   `json:"intervalDays"`
	Ease           *float64 `json:"ease"`
	Lapses         int32    `json:"lapses"`
	OptedOut       bool     `json:"optedOut" doc:"The user took this trick out of review"`
	LastReviewedAt Time     `json:"lastReviewedAt" nullable:"true"`
}

// reviewEventBody is one grading, with the schedule it produced, so the
// history stays readable after the algorithm is tuned.
type reviewEventBody struct {
	ID        ID     `json:"id"`
	GradedAt  Time   `json:"gradedAt"`
	Grade     string `json:"grade" enum:"fail,hard,good,easy"`
	Source    string `json:"source" enum:"derived,manual" doc:"Read from the session's logs, or given by hand"`
	SessionID ID     `json:"sessionId" nullable:"true"`
	LogID     ID     `json:"logId" nullable:"true"`
	// Achieved and Target are what the grade was read from, null for a
	// manual grade.
	Achieved          *float64 `json:"achieved"`
	Target            *float64 `json:"target"`
	IntervalDaysAfter int32    `json:"intervalDaysAfter"`
	EaseAfter         float64  `json:"easeAfter"`
	DueAtAfter        Time     `json:"dueAtAfter"`
}

// reviewBody is the trick page's review section: the schedule and the
// gradings behind it.
type reviewBody struct {
	TrickID ID `json:"trickId"`
	// Schedule is null for a trick that has never been graded or
	// snoozed, which is the normal state for most tricks.
	Schedule      *reviewScheduleBody `json:"schedule"`
	History       []reviewEventBody   `json:"history" doc:"The latest gradings, newest first"`
	TotalGradings int64               `json:"totalGradings" doc:"How many gradings there are in all"`
}

func toReviewBody(trickID ID, r service.Review) reviewBody {
	body := reviewBody{TrickID: trickID, TotalGradings: r.TotalEvents}
	if s := r.Schedule; s != nil {
		body.Schedule = &reviewScheduleBody{
			DueAt:          Time(s.DueAt),
			IntervalDays:   pgInt4Optional(s.IntervalDays),
			Ease:           pgNumeric(s.Ease),
			Lapses:         s.Lapses,
			OptedOut:       s.OptedOut,
			LastReviewedAt: Time(s.LastReviewedAt),
		}
	}
	body.History = mapAll(r.Events, func(e dbgen.TrickReviewEvent) reviewEventBody {
		return reviewEventBody{
			ID:                ID(e.ID),
			GradedAt:          Time(e.GradedAt),
			Grade:             string(e.Grade),
			Source:            string(e.Source),
			SessionID:         ID(e.SessionID),
			LogID:             ID(e.LogID),
			Achieved:          pgNumeric(e.Achieved),
			Target:            pgNumeric(e.Target),
			IntervalDaysAfter: e.IntervalDaysAfter,
			EaseAfter:         pgNumericOrZero(e.EaseAfter),
			DueAtAfter:        Time(e.DueAtAfter),
		}
	})
	return body
}

// dueCountBody is how many tricks are due for review.
type dueCountBody struct {
	Due int64 `json:"due"`
}

// dueTrickBody is a trick whose review has come around.
type dueTrickBody struct {
	Trick          trickBody `json:"trick"`
	DueAt          Time      `json:"dueAt"`
	IntervalDays   *int32    `json:"intervalDays"`
	Ease           *float64  `json:"ease"`
	Lapses         int32     `json:"lapses"`
	LastReviewedAt Time      `json:"lastReviewedAt" nullable:"true"`
}

// reviewService is what the review routes need of service.ReviewService.
type reviewService interface {
	Get(ctx context.Context, owner, trickID pgtype.UUID, historyLimit int32) (service.Review, error)
	DueConstrained(ctx context.Context, owner pgtype.UUID, at time.Time, limit int32, c *service.TrickConstraints) ([]dbgen.DueTricksForReviewRow, error)
	DueCount(ctx context.Context, owner pgtype.UUID, at time.Time) (int64, error)
	Grade(ctx context.Context, owner, trickID, eventID pgtype.UUID, grade dbgen.ReviewGrade) (service.Review, error)
	SetOptedOut(ctx context.Context, owner, trickID pgtype.UUID, optedOut bool) (service.Review, error)
	FillReviewSlots(ctx context.Context, owner, sessionID pgtype.UUID) ([]dbgen.PlanItem, error)
}

// planEntryViewer is what showing a plan's entries needs of
// service.PlanService.
type planEntryViewer interface {
	ViewEntry(ctx context.Context, owner pgtype.UUID, item dbgen.PlanItem) (service.EntryView, error)
}

func registerReviewRoutes(api huma.API, reviews reviewService, tricks trickViews, plans planEntryViewer, sessions sessionConstrainer, auth authenticator) {
	api = tagged(api, "Reviews")

	// respondReview renders a trick's review a service call returned.
	respondReview := func(trickID ID, r service.Review, err error) (*output[reviewBody], error) {
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(toReviewBody(trickID, r)), nil
	}

	// The review queue (#84): tricks with a schedule that has come due.
	// Tricks that have never been graded have no schedule to be due on
	// and come from /tricks/least-recent, the staleness tier of the same
	// list.
	huma.Register(api, huma.Operation{
		OperationID: "list-due-reviews",
		Method:      http.MethodGet,
		Path:        "/practice-reviews/due",
		Summary:     "List the tricks due for review",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Limit     int32 `query:"limit" default:"10" minimum:"1" maximum:"200"`
		SessionID ID    `query:"sessionId" doc:"Keep to this practice session's training constraints, if it has any"`
	}) (*output[[]dueTrickBody], error) {
		user := currentUser(ctx)
		constraints, err := sessionConstraints(ctx, sessions, user.ID, input.SessionID)
		if err != nil {
			return nil, err
		}
		rows, err := reviews.DueConstrained(ctx, user.ID, time.Now(), input.Limit, constraints)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		views, err := tricks.Views(ctx, mapAll(rows, func(r dbgen.DueTricksForReviewRow) dbgen.Trick { return r.Trick }))
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := make([]dueTrickBody, len(rows))
		for i, r := range rows {
			body[i] = dueTrickBody{
				Trick:          toTrickBody(views[i], user.ID),
				DueAt:          Time(r.DueAt),
				IntervalDays:   pgInt4Optional(r.IntervalDays),
				Ease:           pgNumeric(r.Ease),
				Lapses:         r.Lapses,
				LastReviewedAt: Time(r.LastReviewedAt),
			}
		}
		return respond(body), nil
	})

	// The size of the queue, without the tricks: the number on the
	// installed app's icon (#104), which the page and the service worker
	// (#226) both ask for.
	huma.Register(api, huma.Operation{
		OperationID: "count-due-reviews",
		Method:      http.MethodGet,
		Path:        "/practice-reviews/due-count",
		Summary:     "Count the tricks due for review",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*output[dueCountBody], error) {
		n, err := reviews.DueCount(ctx, currentUser(ctx).ID, time.Now())
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(dueCountBody{Due: n}), nil
	})

	// A schedule that cannot be examined is impossible to trust, so the
	// trick page gets the whole of it: the state, the history, and what
	// each grade was read from.
	huma.Register(api, huma.Operation{
		OperationID: "get-trick-review",
		Method:      http.MethodGet,
		Path:        "/tricks/{id}/review",
		Summary:     "Get a trick's review schedule and history",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID      ID    `path:"id"`
		History int32 `query:"history" default:"20" minimum:"0" maximum:"200" doc:"How many gradings to return"`
	}) (*output[reviewBody], error) {
		review, err := reviews.Get(ctx, currentUser(ctx).ID, input.ID.UUID(), input.History)
		return respondReview(input.ID, review, err)
	})

	// Grading by hand: for a trick with no criterion to read a grade
	// from, and for a user who disagrees with the derived one.
	huma.Register(api, huma.Operation{
		OperationID: "grade-trick-review",
		Method:      http.MethodPost,
		Path:        "/tricks/{id}/review/grade",
		Summary:     "Grade a trick by hand",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			ID    NewID  `json:"id" doc:"Client-generated UUIDv7 for the grading"`
			Grade string `json:"grade" enum:"fail,hard,good,easy"`
		}
	}) (*output[reviewBody], error) {
		review, err := reviews.Grade(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.ID.UUID(), dbgen.ReviewGrade(input.Body.Grade))
		return respondReview(input.ID, review, err)
	})

	// Opting a trick out of review, and back in. Not a tag: what a user
	// reviews is theirs, not a property of the pattern.
	huma.Register(api, huma.Operation{
		OperationID: "set-trick-review-opt-out",
		Method:      http.MethodPut,
		Path:        "/tricks/{id}/review/opt-out",
		Summary:     "Take a trick out of review, or back in",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			OptedOut bool `json:"optedOut"`
		}
	}) (*output[reviewBody], error) {
		review, err := reviews.SetOptedOut(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.OptedOut)
		return respondReview(input.ID, review, err)
	})

	// Filling a plan's review slots from the queue: the scheduler
	// feeding the plan, asked for rather than automatic.
	huma.Register(api, huma.Operation{
		OperationID: "fill-review-slots",
		Method:      http.MethodPost,
		Path:        "/practice-sessions/{id}/plan/fill-review-slots",
		Summary:     "Fill a plan's review slots from the queue",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[[]planEntryBody], error) {
		user := currentUser(ctx)
		filled, err := reviews.FillReviewSlots(ctx, user.ID, input.ID.UUID())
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
		return respond(body), nil
	})
}
