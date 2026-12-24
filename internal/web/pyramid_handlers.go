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

// pyramidRunBody is one pyramid practised in a session (#556): its rows,
// base first, and every attempt made at them.
type pyramidRunBody struct {
	ID          ID                         `json:"id"`
	SessionID   ID                         `json:"sessionId"`
	PlanItemID  ID                         `json:"planItemId"`
	Rows        []service.PyramidRow       `json:"rows"`
	Strict      bool                       `json:"strict" doc:"A drop restarts the row instead of counting as a missed rep"`
	Result      []service.PyramidRowResult `json:"result" doc:"Every attempt per row, base first: true made, false dropped"`
	CompletedAt Time                       `json:"completedAt" nullable:"true"`
	CreatedAt   Time                       `json:"createdAt"`
	UpdatedAt   Time                       `json:"updatedAt"`
}

func toPyramidRunBody(r dbgen.PyramidRun) (pyramidRunBody, error) {
	rows, result, err := service.ParsePyramidRun(r)
	if err != nil {
		return pyramidRunBody{}, err
	}
	return pyramidRunBody{
		ID:          ID(r.ID),
		SessionID:   ID(r.SessionID),
		PlanItemID:  ID(r.PlanItemID),
		Rows:        rows,
		Strict:      r.Strict,
		Result:      result,
		CompletedAt: Time(r.CompletedAt),
		CreatedAt:   Time(r.CreatedAt),
		UpdatedAt:   Time(r.UpdatedAt),
	}, nil
}

func respondPyramidRuns(runs []dbgen.PyramidRun, err error) (*output[[]pyramidRunBody], error) {
	if err != nil {
		return nil, serviceErrStatus(err)
	}
	bodies := make([]pyramidRunBody, 0, len(runs))
	for _, r := range runs {
		b, err := toPyramidRunBody(r)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		bodies = append(bodies, b)
	}
	return respond(bodies), nil
}

// pyramidService is what the pyramid routes need of service.PyramidService.
type pyramidService interface {
	Save(ctx context.Context, owner pgtype.UUID, r service.SavePyramidRun) (dbgen.PyramidRun, error)
	ListBySession(ctx context.Context, owner, sessionID pgtype.UUID) ([]dbgen.PyramidRun, error)
}

func registerPyramidRoutes(api huma.API, pyramids pyramidService, auth authenticator) {
	api = tagged(api, "Pyramids")

	// A run is sent whole after every attempt, through the practice outbox
	// like the logs it comes with, so a create and its updates are one
	// idempotent PUT: a replay leaves it as the user left it.
	huma.Register(api, huma.Operation{
		OperationID: "save-pyramid-run",
		Method:      http.MethodPut,
		Path:        "/pyramid-runs/{id}",
		Summary:     "Save a pyramid run",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			SessionID   ID                         `json:"sessionId"`
			PlanItemID  ID                         `json:"planItemId" doc:"The trick entry practised as a pyramid"`
			Rows        []service.PyramidRow       `json:"rows" minItems:"1" maxItems:"10" doc:"Base first"`
			Strict      bool                       `json:"strict,omitempty"`
			Result      []service.PyramidRowResult `json:"result" maxItems:"10"`
			CompletedAt *time.Time                 `json:"completedAt,omitempty" doc:"When the top row was done; it ticks the entry off"`
		}
	}) (*output[pyramidRunBody], error) {
		b := input.Body
		run, err := pyramids.Save(ctx, currentUser(ctx).ID, service.SavePyramidRun{
			ID:          input.ID.UUID(),
			SessionID:   b.SessionID.UUID(),
			PlanItemID:  b.PlanItemID.UUID(),
			Rows:        b.Rows,
			Strict:      b.Strict,
			Result:      b.Result,
			CompletedAt: b.CompletedAt,
		})
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body, err := toPyramidRunBody(run)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respond(body), nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-session-pyramid-runs",
		Method:      http.MethodGet,
		Path:        "/practice-sessions/{id}/pyramid-runs",
		Summary:     "List the pyramid runs of a session",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[[]pyramidRunBody], error) {
		return respondPyramidRuns(pyramids.ListBySession(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})
}
