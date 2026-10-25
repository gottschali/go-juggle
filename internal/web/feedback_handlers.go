package web

import (
	"context"
	"errors"

	"github.com/danielgtaylor/huma/v2"
	"github.com/gottschali/go-juggle/internal/service"
)

type feedbackCreateBody struct {
	ID      string  `json:"id" doc:"Client-generated UUIDv7"`
	Message string  `json:"message" minLength:"1" maxLength:"5000"`
	Email   *string `json:"email,omitempty" maxLength:"320" doc:"Where to answer, for a sender without an account; ignored when signed in"`
	Page    string  `json:"page" maxLength:"500" doc:"The app page it was sent from, e.g. /help"`
}

func feedbackStatus(err error) error {
	if errors.Is(err, service.ErrInvalidFeedback) {
		return huma.Error422UnprocessableEntity(err.Error())
	}
	return serviceErrStatus(err)
}

func registerFeedbackRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	feedback := service.NewFeedbackService(deps.Queries)

	// Anyone may send feedback (optionalAuth): a signed-in sender's account
	// is attached, a visitor may leave an address instead.
	huma.Post(api, "/feedback", func(ctx context.Context, input *struct {
		UserAgent string `header:"User-Agent"`
		Body      feedbackCreateBody
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseNewUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if _, err := feedback.Submit(ctx, user, id, service.FeedbackFields{
			Message: input.Body.Message, Email: input.Body.Email, Page: input.Body.Page, UserAgent: input.UserAgent,
		}); err != nil {
			return nil, feedbackStatus(err)
		}
		return &struct{}{}, nil
	}, optionalAuth(auth))
}
