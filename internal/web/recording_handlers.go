package web

import (
	"context"
	"encoding/json"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

// recordingService is what the routes for recorded sessions need of
// service.RecordingService.
type recordingService interface {
	Import(ctx context.Context, owner pgtype.UUID, r service.Recording) (service.RecordingResult, error)
	ImportFile(ctx context.Context, owner pgtype.UUID, r service.Recording) (service.RecordingResult, error)
	Unsorted(ctx context.Context, owner pgtype.UUID) ([]service.UnsortedRuns, error)
	Sort(ctx context.Context, owner, sessionID pgtype.UUID, numbers []int64, trickID pgtype.UUID) ([]dbgen.PracticeLog, error)
	Discard(ctx context.Context, owner, sessionID pgtype.UUID, numbers []int64) error
	ConfirmBest(ctx context.Context, owner, logID pgtype.UUID) ([]dbgen.PracticeLog, error)
}

type recordingResultBody struct {
	SessionID ID  `json:"sessionId" nullable:"true" doc:"The session the runs went to; null for one without runs, which is not kept, and for one that was deleted"`
	Added     int `json:"added"`
	Skipped   int `json:"skipped" doc:"Runs that were there already"`
	Unsorted  int `json:"unsorted" doc:"Those of the added whose trick is unknown"`
}

var respondRecording = render(func(r service.RecordingResult) recordingResultBody {
	return recordingResultBody{SessionID: ID(r.SessionID), Added: r.Added, Skipped: r.Skipped, Unsorted: r.Unsorted}
})

type recordedRunBody struct {
	N           int64    `json:"n"`
	PerformedAt Time     `json:"performedAt"`
	Seconds     *float64 `json:"seconds"`
	Catches     *int32   `json:"catches"`
	HandCatches *int32   `json:"handCatches" doc:"Catches of the hand wearing the watch, when that is all it knows"`
}

// unsortedRunsBody is a session's runs that say the same about their trick.
type unsortedRunsBody struct {
	SessionID  ID                `json:"sessionId"`
	Name       string            `json:"name" doc:"Empty when the recorder gave none, as are the siteswap and the prop"`
	Siteswap   string            `json:"siteswap"`
	Props      int               `json:"props" doc:"0 when unknown"`
	Prop       *string           `json:"prop" enum:"balls,clubs,rings,diabolo,poi,hoop,bounce,plates,other"`
	Runs       []recordedRunBody `json:"runs" nullable:"false"`
	Suggestion *trickBody        `json:"suggestion,omitempty" doc:"The trick they may be"`
}

func toUnsortedRunsBody(viewer pgtype.UUID) func(service.UnsortedRuns) unsortedRunsBody {
	return func(g service.UnsortedRuns) unsortedRunsBody {
		body := unsortedRunsBody{
			SessionID: ID(g.SessionID), Name: g.Name, Siteswap: g.Siteswap, Props: g.Props,
			Prop: propKindOptional(g.Prop()),
			Runs: mapAll(g.Runs, func(r dbgen.RecordedRun) recordedRunBody {
				return recordedRunBody{
					N: r.N, PerformedAt: Time(r.PerformedAt), Seconds: pgNumeric(r.Seconds),
					Catches: pgInt4Optional(r.Catches), HandCatches: pgInt4Optional(r.HandCatches),
				}
			}),
		}
		if g.Suggestion != nil {
			body.Suggestion = new(toTrickBody(*g.Suggestion, viewer))
		}
		return body
	}
}

func registerRecordingRoutes(api huma.API, recordings recordingService, auth authenticator) {
	huma.Register(tagged(api, "Import"), huma.Operation{
		OperationID:  "import-open-juggling-log",
		Method:       http.MethodPost,
		Path:         "/import/open-juggling-log",
		Summary:      "Import a recorded session",
		Description:  "Takes a session document of the Open Juggling Log, whole. Runs that are there already are skipped.",
		MaxBodyBytes: 8 << 20,
		Middlewares:  requireAuth(api, auth),
	}, func(ctx context.Context, input *struct{ Body json.RawMessage }) (*output[recordingResultBody], error) {
		recording, err := service.ParseRecording(input.Body)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return respondRecording(recordings.ImportFile(ctx, currentUser(ctx).ID, recording))
	})

	api = tagged(api, "Practice")

	huma.Register(api, huma.Operation{
		OperationID: "list-unsorted-runs",
		Method:      http.MethodGet,
		Path:        "/unsorted-runs",
		Summary:     "List the recorded runs whose trick is unknown",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*output[[]unsortedRunsBody], error) {
		user := currentUser(ctx).ID
		return renderAll(toUnsortedRunsBody(user))(recordings.Unsorted(ctx, user))
	})

	huma.Register(api, huma.Operation{
		OperationID: "sort-recorded-runs",
		Method:      http.MethodPost,
		Path:        "/practice-sessions/{id}/unsorted-runs/sort",
		Summary:     "Log unsorted runs of a session for a trick",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			Runs    []int64 `json:"runs" nullable:"false" minItems:"1"`
			TrickID ID      `json:"trickId"`
		}
	}) (*output[[]practiceLogBody], error) {
		return respondLogs(recordings.Sort(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.Runs, input.Body.TrickID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID:   "discard-recorded-runs",
		Method:        http.MethodPost,
		Path:          "/practice-sessions/{id}/unsorted-runs/discard",
		Summary:       "Throw unsorted runs of a session away",
		DefaultStatus: http.StatusNoContent,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			Runs []int64 `json:"runs" nullable:"false" minItems:"1"`
		}
	}) (*struct{}, error) {
		return done(recordings.Discard(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.Runs))
	})

	huma.Register(api, huma.Operation{
		OperationID: "confirm-best",
		Method:      http.MethodPost,
		Path:        "/practice-logs/{id}/confirm-best",
		Summary:     "Let a recorded run count as a best",
		Description: "Confirms every lower run of the trick that waits too, and returns the logs it changed.",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[[]practiceLogBody], error) {
		return respondLogs(recordings.ConfirmBest(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})
}
