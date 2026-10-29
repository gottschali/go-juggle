package web

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	"github.com/gottschali/go-juggle/internal/service"
)

type feedbackCreateBody struct {
	ID      NewID   `json:"id"`
	Message string  `json:"message" minLength:"1" maxLength:"5000"`
	Email   *string `json:"email,omitempty" maxLength:"320" doc:"Where to answer, for a sender without an account; ignored when signed in"`
	Page    string  `json:"page" maxLength:"500" doc:"The app page it was sent from, e.g. /help"`
}

func registerFeedbackRoutes(api huma.API, deps Deps, auth authenticator) {
	api = tagged(api, "Feedback")
	feedback := service.NewFeedbackService(deps.Queries)

	// Anyone may send feedback (optionalAuth): a signed-in sender's account
	// is attached, a visitor may leave an address instead.
	huma.Register(api, huma.Operation{
		OperationID: "send-feedback",
		Method:      http.MethodPost,
		Path:        "/feedback",
		Summary:     "Send feedback",
		Middlewares: optionalAuth(auth),
	}, func(ctx context.Context, input *struct {
		UserAgent string `header:"User-Agent"`
		Body      feedbackCreateBody
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		_, err := feedback.Submit(ctx, user, input.Body.ID.UUID(), service.FeedbackFields{
			Message: input.Body.Message, Email: input.Body.Email, Page: input.Body.Page, UserAgent: input.UserAgent,
		})
		return done(err)
	})
}
