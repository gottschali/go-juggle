package web

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

type gameRecordsBody struct {
	ClearedLevel int32 `json:"clearedLevel" doc:"The highest level cleared in the Siteswap Game (0 for none)"`
	HardcoreBest int32 `json:"hardcoreBest" doc:"The most levels cleared in a row in one hardcore run"`
}

func toGameRecordsBody(r service.GameRecords) gameRecordsBody {
	return gameRecordsBody{ClearedLevel: r.ClearedLevel, HardcoreBest: r.HardcoreBest}
}

var respondGameRecords = render(toGameRecordsBody)

// gameService is what the game routes need of service.GameService.
type gameService interface {
	Get(ctx context.Context, user pgtype.UUID) (service.GameRecords, error)
	Raise(ctx context.Context, user pgtype.UUID, records service.GameRecords) (service.GameRecords, error)
}

func registerGameRoutes(api huma.API, games gameService, auth authenticator) {
	api = tagged(api, "Game")

	huma.Register(api, huma.Operation{
		OperationID: "get-game-records",
		Method:      http.MethodGet,
		Path:        "/game-records",
		Summary:     "Get the user's Siteswap Game records",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*output[gameRecordsBody], error) {
		return respondGameRecords(games.Get(ctx, currentUser(ctx).ID))
	})

	huma.Register(api, huma.Operation{
		OperationID: "raise-game-records",
		Method:      http.MethodPut,
		Path:        "/game-records",
		Summary:     "Raise the user's Siteswap Game records",
		Description: "Each record becomes the given value when that is higher than the stored one, so a lower value changes nothing.",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Body struct {
			ClearedLevel int32 `json:"clearedLevel" minimum:"0" maximum:"100"`
			HardcoreBest int32 `json:"hardcoreBest" minimum:"0" maximum:"100"`
		}
	}) (*output[gameRecordsBody], error) {
		return respondGameRecords(games.Raise(ctx, currentUser(ctx).ID, service.GameRecords{
			ClearedLevel: input.Body.ClearedLevel, HardcoreBest: input.Body.HardcoreBest,
		}))
	})
}
