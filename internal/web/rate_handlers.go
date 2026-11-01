package web

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

// trickRateBody is the conversion between catches and time for one trick:
// the rate in force plus every candidate, so the UI can say what the
// figure is based on and offer the others.
type trickRateBody struct {
	CatchesPerMinute   *float64 `json:"catchesPerMinute" doc:"The rate in force, null when the trick has none"`
	Source             string   `json:"source" enum:"none,pattern,runs,manual" doc:"Where the rate in force comes from: the siteswap, the user's own runs measured both ways, or a rate they set"`
	Pattern            *float64 `json:"pattern" doc:"The siteswap's own rate, shared by every user; null for a trick without a siteswap. The only rate a comparison between users may use"`
	Runs               *float64 `json:"runs" doc:"The rate the user's runs measured both ways show, null when they have none"`
	RunsMeasured       int64    `json:"runsMeasured" doc:"How many runs the measured rate is based on"`
	Manual             *float64 `json:"manual" doc:"The rate the user set by hand, null when they have not"`
	MinSeconds         float64  `json:"minSeconds" doc:"The shortest run worth converting, in seconds"`
	MinEstimateSeconds float64  `json:"minEstimateSeconds" doc:"From how long a run an estimated catch count is worth showing, in seconds"`
}

// positive renders a rate that is 0 when absent as a nullable field.
func positive(f float64) *float64 {
	if f <= 0 {
		return nil
	}
	return &f
}

func toTrickRateBody(r service.TrickRate) trickRateBody {
	return trickRateBody{
		CatchesPerMinute:   positive(r.CatchesPerMinute),
		Source:             string(r.Source),
		Pattern:            positive(r.Pattern),
		Runs:               positive(r.Runs),
		RunsMeasured:       r.RunsMeasured,
		Manual:             positive(r.Manual),
		MinSeconds:         service.MinConvertibleSeconds,
		MinEstimateSeconds: service.MinEstimateSeconds,
	}
}

var respondRate = render(toTrickRateBody)

// registerRateRoutes serves the catches-per-minute rate of a trick: how a
// duration and a catch count convert into each other (#203,
// doc/adr/0003). Every route needs the trick readable, like its stats;
// a rate of one's own is per-user data, so owning the trick is not
// required.
// rateService is what the rate routes need of service.RateService.
type rateService interface {
	Get(ctx context.Context, owner, trickID pgtype.UUID) (service.TrickRate, error)
	Set(ctx context.Context, owner, trickID pgtype.UUID, catchesPerMinute float64) (service.TrickRate, error)
	Clear(ctx context.Context, owner, trickID pgtype.UUID) (service.TrickRate, error)
}

func registerRateRoutes(api huma.API, rates rateService, auth authenticator) {
	api = tagged(api, "Rates")

	huma.Register(api, huma.Operation{
		OperationID: "get-trick-rate",
		Method:      http.MethodGet,
		Path:        "/tricks/{id}/rate",
		Summary:     "Get a trick's catches-per-minute rate",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[trickRateBody], error) {
		return respondRate(rates.Get(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "set-trick-rate",
		Method:      http.MethodPut,
		Path:        "/tricks/{id}/rate",
		Summary:     "Set the user's own rate for a trick",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			CatchesPerMinute float64 `json:"catchesPerMinute" minimum:"10" maximum:"1200" doc:"The user's own rate for this trick, overriding both their measured runs and the pattern"`
		}
	}) (*output[trickRateBody], error) {
		return respondRate(rates.Set(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.CatchesPerMinute))
	})

	huma.Register(api, huma.Operation{
		OperationID: "clear-trick-rate",
		Method:      http.MethodDelete,
		Path:        "/tricks/{id}/rate",
		Summary:     "Clear the user's own rate for a trick",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[trickRateBody], error) {
		return respondRate(rates.Clear(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})
}
