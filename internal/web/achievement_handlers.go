package web

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	"github.com/gottschali/go-juggle/internal/service"
)

// AchievementCandidateBody identifies an owner-only achievement the user can publish.
type AchievementCandidateBody struct {
	Content  service.AchievementContent `json:"content"`
	Journey  *service.MilestoneJourney  `json:"journey,omitempty"`
	SourceID ID                         `json:"sourceId"`
}

type achievementShareBody struct {
	Content service.AchievementContent `json:"content"`
	TrickID *ID                        `json:"trickId,omitempty"`
	Owned   bool                       `json:"owned"`
}

type achievementTokenPath struct {
	Token string `path:"token" minLength:"20" maxLength:"64"`
}

func toAchievementCandidate(event service.AchievementCandidate) AchievementCandidateBody {
	return AchievementCandidateBody{Content: event.AchievementContent, Journey: event.Journey, SourceID: ID(event.SourceID)}
}

func registerAchievementRoutes(api huma.API, shares *service.AchievementShares, auth authenticator) {
	api = tagged(api, "Achievements")
	huma.Register(api, huma.Operation{
		OperationID: "get-log-achievements", Method: http.MethodGet, Path: "/practice-logs/{id}/achievements",
		Summary: "Get the records and goals reached by your practice log", Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, in *idPath) (*profileResponse[[]AchievementCandidateBody], error) {
		events, err := shares.ForLog(ctx, currentUser(ctx).ID, in.ID.UUID())
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return profileResponseOf(mapAll(events, toAchievementCandidate)), nil
	})
	huma.Register(api, huma.Operation{
		OperationID: "get-marked-goal-achievement", Method: http.MethodGet, Path: "/goals/{id}/achievement",
		Summary: "Get your goal as it would be shared: reached, or its progress so far", Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, in *idPath) (*profileResponse[AchievementCandidateBody], error) {
		event, err := shares.ForGoal(ctx, currentUser(ctx).ID, in.ID.UUID())
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return profileResponseOf(toAchievementCandidate(event)), nil
	})
	huma.Register(api, huma.Operation{
		OperationID: "create-achievement-share", Method: http.MethodPost, Path: "/achievement-shares",
		Summary: "Create an unlisted link to your achievement", DefaultStatus: http.StatusCreated,
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, in *struct {
		Body struct {
			SourceID ID     `json:"sourceId"`
			Kind     string `json:"kind" enum:"goal,catches,duration"`
		}
	}) (*profileResponse[struct {
		Token string `json:"token"`
	}], error) {
		row, err := shares.Create(ctx, currentUser(ctx).ID, in.Body.SourceID.UUID(), in.Body.Kind)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return profileResponseOf(struct {
			Token string `json:"token"`
		}{row.Token}), nil
	})
	huma.Register(api, huma.Operation{
		OperationID: "get-achievement-share", Method: http.MethodGet, Path: "/achievement-shares/{token}",
		Summary: "Read a shared achievement", Middlewares: optionalAuth(auth),
	}, func(ctx context.Context, in *achievementTokenPath) (*profileResponse[achievementShareBody], error) {
		row, content, trick, err := shares.Get(ctx, in.Token)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		user, signedIn := UserFromContext(ctx)
		body := achievementShareBody{Content: content, Owned: signedIn && row.UserID == user.ID}
		if trick.Valid {
			id := ID(trick)
			body.TrickID = &id
		}
		return profileResponseOf(body), nil
	})
	huma.Register(api, huma.Operation{
		OperationID: "revoke-achievement-share", Method: http.MethodDelete, Path: "/achievement-shares/{token}",
		Summary: "Turn off an achievement link", Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, in *achievementTokenPath) (*struct{}, error) {
		return done(shares.Revoke(ctx, currentUser(ctx).ID, in.Token))
	})
}
