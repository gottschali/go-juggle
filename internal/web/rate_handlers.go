package web

import (
	"context"
	"errors"

	"github.com/danielgtaylor/huma/v2"
	"github.com/gottschali/go-juggle/internal/service"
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

// registerRateRoutes serves the catches-per-minute rate of a trick: how a
// duration and a catch count convert into each other (#203,
// docs/adr/0003). Reading needs the trick readable, like its stats;
// setting a rate of one's own is per-user data, so owning the trick is
// not required.
func registerRateRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	tricks := service.NewTrickService(deps.Queries, deps.DB)
	rates := service.NewRateService(deps.Queries)

	huma.Get(api, "/tricks/{id}/rate", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body trickRateBody }, error) {
		user, _ := UserFromContext(ctx)
		trickID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if _, err := tricks.GetReadable(ctx, user.ID, trickID); err != nil {
			return nil, serviceErrStatus(err)
		}
		rate, err := rates.Get(ctx, user.ID, trickID)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body trickRateBody }{Body: toTrickRateBody(rate)}, nil
	}, requireAuth(api, auth))

	huma.Put(api, "/tricks/{id}/rate", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			CatchesPerMinute float64 `json:"catchesPerMinute" minimum:"10" maximum:"1200" doc:"The user's own rate for this trick, overriding both their measured runs and the pattern"`
		}
	}) (*struct{ Body trickRateBody }, error) {
		user, _ := UserFromContext(ctx)
		trickID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if _, err := tricks.GetReadable(ctx, user.ID, trickID); err != nil {
			return nil, serviceErrStatus(err)
		}
		rate, err := rates.Set(ctx, user.ID, trickID, input.Body.CatchesPerMinute)
		if err != nil {
			if errors.Is(err, service.ErrRateOutOfRange) {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body trickRateBody }{Body: toTrickRateBody(rate)}, nil
	}, requireAuth(api, auth))

	huma.Delete(api, "/tricks/{id}/rate", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body trickRateBody }, error) {
		user, _ := UserFromContext(ctx)
		trickID, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if _, err := tricks.GetReadable(ctx, user.ID, trickID); err != nil {
			return nil, serviceErrStatus(err)
		}
		rate, err := rates.Clear(ctx, user.ID, trickID)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body trickRateBody }{Body: toTrickRateBody(rate)}, nil
	}, requireAuth(api, auth))
}
