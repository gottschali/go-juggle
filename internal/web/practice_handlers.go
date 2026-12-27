package web

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/gottschali/go-juggle/internal/apiwire"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgtype"
)

// trickIDKey is the wire name of a log's trick, in JSON bodies and queries.
const trickIDKey = "trickId"

// sessionlessLogsPath lists the logs that belong to no session.
const sessionlessLogsPath = "/practice-logs/sessionless"

type practiceSessionBody struct {
	ID        ID      `json:"id"`
	StartedAt Time    `json:"startedAt"`
	EndedAt   Time    `json:"endedAt" nullable:"true"`
	Location  *string `json:"location"`
	Note      *string `json:"note"`
	MapTag    *string `json:"mapTag,omitempty"`
	LinkURL   *string `json:"linkUrl,omitempty"`
	PausedAt  Time    `json:"pausedAt" nullable:"true" doc:"Set while the session is paused"`
	// Pauses already over; practiced time is endedAt - startedAt - pausedSeconds.
	PausedSeconds int32                     `json:"pausedSeconds" doc:"Total length of the session's finished pauses"`
	CreatedAt     Time                      `json:"createdAt"`
	UpdatedAt     Time                      `json:"updatedAt"`
	Constraints   *service.TrickConstraints `json:"constraints,omitempty" doc:"What the session's suggestions keep to; absent for none"`
	RecordedBy    *string                   `json:"recordedBy,omitempty" doc:"The watch or app that recorded the session; absent for one logged here"`
}

// sessionConstrainer is what a suggestion route needs of the sessions:
// the training constraints of one.
type sessionConstrainer interface {
	Constraints(ctx context.Context, owner, id pgtype.UUID) (*service.TrickConstraints, error)
}

// sessionConstraints are the training constraints of the session a
// suggestion route was asked about (its sessionId parameter); nil without
// one, or for a session that has none.
func sessionConstraints(
	ctx context.Context, sessions sessionConstrainer, user pgtype.UUID, sessionID ID,
) (*service.TrickConstraints, error) {
	if !sessionID.Valid {
		return nil, nil
	}
	c, err := sessions.Constraints(ctx, user, sessionID.UUID())
	if err != nil {
		return nil, serviceErrStatus(err)
	}
	return c, nil
}

// toConstraints reads a constraints column for a response body. One that
// no longer decodes reads as none rather than failing the whole response.
func toConstraints(raw []byte) *service.TrickConstraints {
	c, err := service.ParseConstraints(raw)
	if err != nil {
		return nil
	}
	return c
}

func toPracticeSessionBody(s dbgen.PracticeSession) practiceSessionBody {
	return practiceSessionBody{
		ID:            ID(s.ID),
		StartedAt:     Time(s.StartedAt),
		EndedAt:       Time(s.EndedAt),
		Location:      pgText(s.Location),
		Note:          pgText(s.Note),
		MapTag:        pgText(s.MapTag),
		LinkURL:       pgText(s.LinkUrl),
		PausedAt:      Time(s.PausedAt),
		PausedSeconds: s.PausedSeconds,
		CreatedAt:     Time(s.CreatedAt),
		UpdatedAt:     Time(s.UpdatedAt),
		Constraints:   toConstraints(s.Constraints),
		RecordedBy:    pgText(s.RecorderDevice),
	}
}

// practiceLogBody is a log on the wire (internal/apiwire).
type practiceLogBody = apiwire.PracticeLogBody

func toPracticeLogBody(l dbgen.PracticeLog) practiceLogBody {
	return practiceLogBody{
		ID:              ID(l.ID),
		SessionID:       ID(l.SessionID),
		TrickID:         ID(l.TrickID),
		Metric:          string(l.Metric),
		Grain:           string(l.Grain),
		Attempts:        l.Attempts,
		SumValue:        pgNumeric(l.SumValue),
		MaxValue:        pgNumeric(l.MaxValue),
		MinValue:        pgNumeric(l.MinValue),
		PerformedAt:     Time(l.PerformedAt),
		Side:            handSideOptional(l.Side),
		Prop:            propKindOptional(l.Prop),
		DurationSeconds: pgNumeric(l.DurationSeconds),
		PyramidRunID:    ID(l.PyramidRunID),
		PyramidRow:      pgInt2Optional(l.PyramidRow),
		BestUnconfirmed: l.BestUnconfirmed,
		CreatedAt:       Time(l.CreatedAt),
		UpdatedAt:       Time(l.UpdatedAt),
	}
}

var (
	respondSession = render(toPracticeSessionBody)
	respondLog     = render(toPracticeLogBody)
	respondLogs    = renderAll(toPracticeLogBody)
)

// practiceSessions is what the practice routes need of
// service.PracticeSessionService, so their tests can stand in for it.
type practiceSessions interface {
	sessionConstrainer
	Create(ctx context.Context, owner, id pgtype.UUID, startedAt time.Time, location, note *string) (dbgen.PracticeSession, error)
	CreatePast(ctx context.Context, owner, id pgtype.UUID, startedAt, endedAt time.Time, location, note, mapTag *string, latitude, longitude *float64) (dbgen.PracticeSession, error)
	List(ctx context.Context, owner pgtype.UUID) ([]dbgen.PracticeSession, error)
	Get(ctx context.Context, owner, id pgtype.UUID) (dbgen.PracticeSession, error)
	End(ctx context.Context, owner, id pgtype.UUID, endedAt time.Time) (dbgen.PracticeSession, error)
	Pause(ctx context.Context, owner, id pgtype.UUID, pausedAt time.Time) (dbgen.PracticeSession, error)
	Resume(ctx context.Context, owner, id pgtype.UUID, resumedAt time.Time) (dbgen.PracticeSession, error)
	Edit(ctx context.Context, owner, id pgtype.UUID, startedAt time.Time, endedAt *time.Time, linkURL, mapTag *string) (dbgen.PracticeSession, error)
	UpdateDetails(ctx context.Context, owner, id pgtype.UUID, location, note *string) (dbgen.PracticeSession, error)
	SetConstraints(ctx context.Context, owner, id pgtype.UUID, c *service.TrickConstraints) (dbgen.PracticeSession, error)
	Delete(ctx context.Context, owner, id pgtype.UUID) error
	AttachLogs(ctx context.Context, owner, id pgtype.UUID, logIDs []pgtype.UUID) ([]dbgen.PracticeLog, error)
}

// practiceLogs is what the practice routes need of
// service.PracticeLogService.
type practiceLogs interface {
	Create(ctx context.Context, owner pgtype.UUID, p service.CreateLogParams) (dbgen.PracticeLog, error)
	ListBySession(ctx context.Context, owner, sessionID pgtype.UUID) ([]dbgen.PracticeLog, error)
	ListByTrick(ctx context.Context, owner, trickID pgtype.UUID, limit int32) ([]dbgen.PracticeLog, error)
	ListByUser(ctx context.Context, owner pgtype.UUID, before time.Time, beforeID pgtype.UUID, limit, offset int32) ([]dbgen.PracticeLog, error)
	ListSessionless(ctx context.Context, owner pgtype.UUID, after, before time.Time, limit int32) ([]dbgen.PracticeLog, error)
	Update(ctx context.Context, owner, id pgtype.UUID, p service.UpdateLogParams) (dbgen.PracticeLog, error)
	Delete(ctx context.Context, owner, id pgtype.UUID) error
	WriteCSV(ctx context.Context, owner pgtype.UUID, w io.Writer) error
}

// logsBefore is the upper bound of a log listing: the request's before,
// or without one a day from now, which no log is performed after.
func logsBefore(before time.Time) time.Time {
	if before.IsZero() {
		return time.Now().Add(24 * time.Hour)
	}
	return before
}

// listLogsInput pages through all of a user's logs, newest first. A page
// starts where the last one ended: before is the last log's performedAt,
// and beforeId its id, for the logs performed at that same time. Or offset
// skips to a page by its number.
type listLogsInput struct {
	Before   time.Time `query:"before" doc:"Only logs performed before this time"`
	BeforeID ID        `query:"beforeId" doc:"With before: the last log on the previous page, so the logs performed at before that sort after it come next"`
	Limit    int32     `query:"limit" default:"50" minimum:"1" maximum:"500"`
	Offset   int32     `query:"offset" default:"0" minimum:"0" doc:"How many logs to skip, to open a page by its number"`
}

func (in *listLogsInput) Resolve(ctx huma.Context) []error {
	var errs []error
	if in.BeforeID.Valid && in.Before.IsZero() {
		errs = append(errs, &huma.ErrorDetail{
			Location: "query.beforeId", Value: in.BeforeID,
			Message: "beforeId says where in the logs performed at before to go on from, so it needs before",
		})
	}
	// This route used to serve these two lists as well, picked by a
	// parameter. A client from before they moved (an installed app not
	// yet updated) fails rather than being handed every log instead.
	for _, moved := range []struct{ param, route string }{
		{"trickId", "/tricks/{id}/logs"},
		{"sessionless", sessionlessLogsPath},
	} {
		if value := ctx.Query(moved.param); value != "" {
			errs = append(errs, &huma.ErrorDetail{
				Location: "query." + moved.param, Value: value,
				Message: "these logs are listed by " + moved.route,
			})
		}
	}
	return errs
}

// listSessionlessLogsInput is the logs that belong to no session within a
// time range, oldest first: the ones a session could take in.
type listSessionlessLogsInput struct {
	After  time.Time `query:"after" doc:"Only logs performed at or after this time"`
	Before time.Time `query:"before" doc:"Only logs performed before this time"`
	Limit  int32     `query:"limit" default:"50" minimum:"1" maximum:"500"`
}

func (in *listSessionlessLogsInput) Resolve(huma.Context) []error {
	if !in.Before.IsZero() && in.After.After(in.Before) {
		return []error{&huma.ErrorDetail{
			Location: "query.after", Value: in.After,
			Message: "after must not be later than before",
		}}
	}
	return nil
}

// csvOutput is a CSV file to download.
type csvOutput struct {
	ContentType        string `header:"Content-Type"`
	ContentDisposition string `header:"Content-Disposition"`
	Body               []byte
}

func registerPracticeRoutes(api huma.API, sessions practiceSessions, logs practiceLogs, auth authenticator) {
	api = tagged(api, "Practice")

	huma.Register(api, huma.Operation{
		OperationID:   "create-practice-session",
		Method:        http.MethodPost,
		Path:          "/practice-sessions",
		Summary:       "Start or record a practice session",
		DefaultStatus: http.StatusCreated,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Body struct {
			ID        NewID      `json:"id"`
			StartedAt time.Time  `json:"startedAt"`
			EndedAt   *time.Time `json:"endedAt,omitempty" doc:"Set to record a completed session"`
			Latitude  *float64   `json:"latitude,omitempty" minimum:"-90" maximum:"90"`
			Longitude *float64   `json:"longitude,omitempty" minimum:"-180" maximum:"180"`
			MapTag    *string    `json:"mapTag,omitempty" maxLength:"80"`
			Location  *string    `json:"location,omitempty"`
			Note      *string    `json:"note,omitempty"`
		}
	}) (*output[practiceSessionBody], error) {
		body := input.Body
		if (body.Latitude == nil) != (body.Longitude == nil) {
			return nil, huma.Error422UnprocessableEntity("Provide both latitude and longitude.")
		}
		if body.EndedAt != nil {
			return respondSession(sessions.CreatePast(ctx, currentUser(ctx).ID, body.ID.UUID(), body.StartedAt, *body.EndedAt, body.Location, body.Note, body.MapTag, body.Latitude, body.Longitude))
		}
		if body.Latitude != nil || body.MapTag != nil {
			return nil, huma.Error422UnprocessableEntity("Provide an end time when recording a session with a pin or map tag.")
		}
		return respondSession(sessions.Create(ctx, currentUser(ctx).ID, input.Body.ID.UUID(), input.Body.StartedAt, input.Body.Location, input.Body.Note))
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-practice-sessions",
		Method:      http.MethodGet,
		Path:        "/practice-sessions",
		Summary:     "List the user's practice sessions",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*output[[]practiceSessionBody], error) {
		return renderAll(toPracticeSessionBody)(sessions.List(ctx, currentUser(ctx).ID))
	})

	huma.Register(api, huma.Operation{
		OperationID: "get-practice-session",
		Method:      http.MethodGet,
		Path:        "/practice-sessions/{id}",
		Summary:     "Get a practice session",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[practiceSessionBody], error) {
		return respondSession(sessions.Get(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-session-logs",
		Method:      http.MethodGet,
		Path:        "/practice-sessions/{id}/logs",
		Summary:     "List a session's logs",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*output[[]practiceLogBody], error) {
		return respondLogs(logs.ListBySession(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	// Logs made before the session was started, taken into it.
	huma.Register(api, huma.Operation{
		OperationID: "attach-session-logs",
		Method:      http.MethodPost,
		Path:        "/practice-sessions/{id}/logs",
		Summary:     "Take logs made without a session into one",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			LogIDs []ID `json:"logIds" minItems:"1" maxItems:"500" doc:"Logs of the user's that belong to no session"`
		}
	}) (*output[[]practiceLogBody], error) {
		logIDs := mapAll(input.Body.LogIDs, ID.UUID)
		return respondLogs(sessions.AttachLogs(ctx, currentUser(ctx).ID, input.ID.UUID(), logIDs))
	})

	huma.Register(api, huma.Operation{
		OperationID: "end-practice-session",
		Method:      http.MethodPatch,
		Path:        "/practice-sessions/{id}/end",
		Summary:     "End a practice session",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			EndedAt time.Time `json:"endedAt"`
		}
	}) (*output[practiceSessionBody], error) {
		return respondSession(sessions.End(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.EndedAt))
	})

	for _, action := range []struct {
		id, path, summary string
		do                func(context.Context, pgtype.UUID, pgtype.UUID, time.Time) (dbgen.PracticeSession, error)
	}{
		{"pause-practice-session", "/practice-sessions/{id}/pause", "Pause a practice session", sessions.Pause},
		{"resume-practice-session", "/practice-sessions/{id}/resume", "Resume a paused practice session", sessions.Resume},
	} {
		huma.Register(api, huma.Operation{
			OperationID: action.id,
			Method:      http.MethodPatch,
			Path:        action.path,
			Summary:     action.summary,
			Middlewares: requireAuth(api, auth),
		}, func(ctx context.Context, input *struct {
			ID   ID `path:"id"`
			Body struct {
				At time.Time `json:"at" doc:"When the session was paused or resumed"`
			}
		}) (*output[practiceSessionBody], error) {
			return respondSession(action.do(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.At))
		})
	}

	huma.Register(api, huma.Operation{
		OperationID: "update-session-times",
		Method:      http.MethodPatch,
		Path:        "/practice-sessions/{id}/times",
		Summary:     "Edit a session's times, map tag, or link",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			StartedAt time.Time  `json:"startedAt"`
			EndedAt   *time.Time `json:"endedAt,omitempty" doc:"Required for an ended session, absent for a running one"`
			LinkURL   *string    `json:"linkUrl,omitempty" maxLength:"2048" doc:"A private photo or video link; empty clears it"`
			MapTag    *string    `json:"mapTag,omitempty" maxLength:"80" doc:"A private map tag; empty clears it"`
		}
	}) (*output[practiceSessionBody], error) {
		return respondSession(sessions.Edit(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.StartedAt, input.Body.EndedAt, input.Body.LinkURL, input.Body.MapTag))
	})

	// Where and what a session is: the two fields it carries from the
	// moment it is planned, so this is the one session route a plan can
	// still be reached through. An omitted field is left alone and an
	// empty one is cleared, since each is edited from its own input.
	huma.Register(api, huma.Operation{
		OperationID: "update-practice-session",
		Method:      http.MethodPatch,
		Path:        "/practice-sessions/{id}",
		Summary:     "Change a session's location or note",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			Location *string `json:"location,omitempty"`
			Note     *string `json:"note,omitempty"`
		}
	}) (*output[practiceSessionBody], error) {
		return respondSession(sessions.UpdateDetails(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.Location, input.Body.Note))
	})

	// A session's constraints for training, planned or running:
	// the filters its suggestions keep to. Omitted, or keeping nothing
	// out, clears them.
	huma.Register(api, huma.Operation{
		OperationID: "set-session-constraints",
		Method:      http.MethodPut,
		Path:        "/practice-sessions/{id}/constraints",
		Summary:     "Set a session's training constraints",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			Constraints *service.TrickConstraints `json:"constraints,omitempty"`
		}
	}) (*output[practiceSessionBody], error) {
		return respondSession(sessions.SetConstraints(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Body.Constraints))
	})

	huma.Register(api, huma.Operation{
		OperationID: "delete-practice-session",
		Method:      http.MethodDelete,
		Path:        "/practice-sessions/{id}",
		Summary:     "Delete a practice session",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*struct{}, error) {
		return done(sessions.Delete(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	huma.Register(api, huma.Operation{
		OperationID:   "create-practice-log",
		Method:        http.MethodPost,
		Path:          "/practice-logs",
		Summary:       "Log practice",
		DefaultStatus: http.StatusCreated,
		Middlewares:   requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		Body apiwire.CreatePracticeLogRequest
	}) (*output[practiceLogBody], error) {
		b := input.Body
		return respondLog(logs.Create(ctx, currentUser(ctx).ID, service.CreateLogParams{
			ID:              b.ID.UUID(),
			SessionID:       b.SessionID.UUID(),
			TrickID:         b.TrickID.UUID(),
			Metric:          dbgen.Metric(b.Metric),
			Grain:           dbgen.Grain(b.Grain),
			Attempts:        b.Attempts,
			SumValue:        b.SumValue,
			MaxValue:        b.MaxValue,
			MinValue:        b.MinValue,
			PerformedAt:     b.PerformedAt,
			Side:            handSide(b.Side),
			Prop:            propKind(b.Prop),
			DurationSeconds: b.DurationSeconds,
			PyramidRunID:    b.PyramidRunID.UUID(),
			PyramidRow:      b.PyramidRow,
		}))
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-practice-logs",
		Method:      http.MethodGet,
		Path:        "/practice-logs",
		Summary:     "Page through the user's logs, newest first",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *listLogsInput) (*output[[]practiceLogBody], error) {
		return respondLogs(logs.ListByUser(ctx, currentUser(ctx).ID, logsBefore(input.Before), input.BeforeID.UUID(), input.Limit, input.Offset))
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-sessionless-logs",
		Method:      http.MethodGet,
		Path:        sessionlessLogsPath,
		Summary:     "List the logs that belong to no session, oldest first",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *listSessionlessLogsInput) (*output[[]practiceLogBody], error) {
		return respondLogs(logs.ListSessionless(ctx, currentUser(ctx).ID, input.After, logsBefore(input.Before), input.Limit))
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-trick-logs",
		Method:      http.MethodGet,
		Path:        "/tricks/{id}/logs",
		Summary:     "List the user's latest logs of a trick",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID    ID    `path:"id"`
		Limit int32 `query:"limit" default:"50" minimum:"1" maximum:"500"`
	}) (*output[[]practiceLogBody], error) {
		return respondLogs(logs.ListByTrick(ctx, currentUser(ctx).ID, input.ID.UUID(), input.Limit))
	})

	huma.Register(api, huma.Operation{
		OperationID: "update-practice-log",
		Method:      http.MethodPatch,
		Path:        "/practice-logs/{id}",
		Summary:     "Change a practice log",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *struct {
		ID   ID `path:"id"`
		Body struct {
			Attempts        int32     `json:"attempts" minimum:"1"`
			SumValue        *float64  `json:"sumValue,omitempty"`
			MaxValue        *float64  `json:"maxValue,omitempty"`
			MinValue        *float64  `json:"minValue,omitempty"`
			PerformedAt     time.Time `json:"performedAt"`
			DurationSeconds *float64  `json:"durationSeconds,omitempty" exclusiveMinimum:"0" doc:"On a catches log: the run's time; left out, the log measures catches only"`
			Prop            string    `json:"prop,omitempty" enum:"balls,clubs,rings,diabolo,poi,hoop,bounce,plates,other" doc:"What it was juggled with; left out, the log counts as its trick's prop"`
		}
	}) (*output[practiceLogBody], error) {
		b := input.Body
		return respondLog(logs.Update(ctx, currentUser(ctx).ID, input.ID.UUID(), service.UpdateLogParams{
			Attempts:        b.Attempts,
			SumValue:        b.SumValue,
			MaxValue:        b.MaxValue,
			MinValue:        b.MinValue,
			PerformedAt:     b.PerformedAt,
			DurationSeconds: b.DurationSeconds,
			Prop:            propKind(b.Prop),
		}))
	})

	huma.Register(api, huma.Operation{
		OperationID: "delete-practice-log",
		Method:      http.MethodDelete,
		Path:        "/practice-logs/{id}",
		Summary:     "Delete a practice log",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, input *idPath) (*struct{}, error) {
		return done(logs.Delete(ctx, currentUser(ctx).ID, input.ID.UUID()))
	})

	// Every practice log as CSV, for keeping or analysing elsewhere.
	huma.Register(api, huma.Operation{
		OperationID: "export-practice-logs",
		Method:      http.MethodGet,
		Path:        "/export/practice-logs.csv",
		Summary:     "Download every practice log as CSV",
		Middlewares: requireAuth(api, auth),
	}, func(ctx context.Context, _ *struct{}) (*csvOutput, error) {
		var buf bytes.Buffer
		if err := logs.WriteCSV(ctx, currentUser(ctx).ID, &buf); err != nil {
			return nil, serviceErrStatus(err)
		}
		return &csvOutput{
			ContentType:        "text/csv; charset=utf-8",
			ContentDisposition: fmt.Sprintf(`attachment; filename="go-juggle-practice-%s.csv"`, time.Now().Format(time.DateOnly)),
			Body:               buf.Bytes(),
		}, nil
	})
}
