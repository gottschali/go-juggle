package web

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/limits"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

type feedbackCreateBody struct {
	TrickID *ID     `json:"trickId,omitempty" doc:"The community trick this feedback is about"`
	ID      NewID   `json:"id"`
	Message string  `json:"message" minLength:"1" maxLength:"5000"`
	Email   *string `json:"email,omitempty" maxLength:"320" doc:"Where to answer, for a sender without an account; ignored when signed in"`
	Page    string  `json:"page" maxLength:"500" doc:"The app page it was sent from, e.g. /help"`
}

// feedbackService is what the feedback route needs of
// service.FeedbackService.
type feedbackService interface {
	Submit(ctx context.Context, user dbgen.User, id pgtype.UUID, fields service.FeedbackFields) (dbgen.Feedback, error)
}

func registerFeedbackRoutes(api huma.API, feedback feedbackService, auth authenticator) {
	api = tagged(api, "Feedback")

	// Anyone may send feedback (optionalAuth): a signed-in sender's account
	// is attached, a visitor may leave an address instead.
	huma.Register(api, huma.Operation{
		OperationID: "send-feedback",
		Method:      http.MethodPost,
		Path:        "/feedback",
		Summary:     "Send feedback",
		Errors:      []int{http.StatusNotFound},
		Middlewares: append(optionalAuth(auth), networkRateLimit(api, limits.VisitorFeedback)...),
	}, func(ctx context.Context, input *struct {
		UserAgent string `header:"User-Agent"`
		Body      feedbackCreateBody
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		var trickID pgtype.UUID
		if input.Body.TrickID != nil {
			trickID = input.Body.TrickID.UUID()
		}
		_, err := feedback.Submit(ctx, user, input.Body.ID.UUID(), service.FeedbackFields{
			TrickID: trickID, Message: input.Body.Message, Email: input.Body.Email, Page: input.Body.Page, UserAgent: input.UserAgent,
		})
		return done(err)
	})
}
