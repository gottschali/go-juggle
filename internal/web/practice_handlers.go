package web

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
)

// dbConstraintStatus maps a *pgconn.PgError from a CHECK/unique violation
// or the practice_log_guard trigger's RAISE EXCEPTION (no explicit
// SQLSTATE, so Postgres reports it as P0001) to a client-actionable HTTP
// status, so a bad quick-log submission comes back as a 422 with the
// database's own message instead of an opaque 500.
func dbConstraintStatus(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "23505": // unique_violation
			return huma.Error409Conflict(pgErr.Message)
		case "23514", "P0001": // check_violation, practice_log_guard's RAISE EXCEPTION
			return huma.Error422UnprocessableEntity(pgErr.Message)
		}
	}
	return huma.Error500InternalServerError("unexpected error", err)
}

type practiceSessionBody struct {
	ID        string  `json:"id"`
	StartedAt string  `json:"startedAt"`
	EndedAt   *string `json:"endedAt"`
	Location  *string `json:"location"`
	Note      *string `json:"note"`
	PausedAt  *string `json:"pausedAt" doc:"Set while the session is paused"`
	// Pauses already over; practiced time is endedAt - startedAt - pausedSeconds.
	PausedSeconds int32                     `json:"pausedSeconds" doc:"Total length of the session's finished pauses"`
	CreatedAt     string                    `json:"createdAt"`
	UpdatedAt     string                    `json:"updatedAt"`
	Constraints   *service.TrickConstraints `json:"constraints,omitempty" doc:"What the session's suggestions keep to (#147); absent for none"`
}

// sessionConstraints are the training constraints of the session a
// suggestion route was asked about (its sessionId parameter); nil without
// one, or for a session that has none.
func sessionConstraints(
	ctx context.Context, sessions *service.PracticeSessionService, user pgtype.UUID, sessionID string,
) (*service.TrickConstraints, error) {
	if sessionID == "" {
		return nil, nil
	}
	id, err := parseUUID(sessionID)
	if err != nil {
		return nil, huma.Error422UnprocessableEntity(err.Error())
	}
	c, err := sessions.Constraints(ctx, user, id)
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
		ID:            pgUUID(s.ID),
		StartedAt:     pgTime(s.StartedAt),
		EndedAt:       pgTimeOptional(s.EndedAt),
		Location:      pgText(s.Location),
		Note:          pgText(s.Note),
		PausedAt:      pgTimeOptional(s.PausedAt),
		PausedSeconds: s.PausedSeconds,
		CreatedAt:     pgTime(s.CreatedAt),
		UpdatedAt:     pgTime(s.UpdatedAt),
		Constraints:   toConstraints(s.Constraints),
	}
}

type practiceLogBody struct {
	ID              string   `json:"id"`
	SessionID       *string  `json:"sessionId"`
	TrickID         string   `json:"trickId"`
	Metric          string   `json:"metric"`
	Grain           string   `json:"grain"`
	Attempts        int32    `json:"attempts"`
	SumValue        *float64 `json:"sumValue"`
	MaxValue        *float64 `json:"maxValue"`
	MinValue        *float64 `json:"minValue"`
	PerformedAt     string   `json:"performedAt"`
	Side            *string  `json:"side" enum:"left,right" doc:"The hand a one-sided (even period) pattern was done on, null if not said"`
	DurationSeconds *float64 `json:"durationSeconds" doc:"On a catches log measured both ways: the time the run took, in seconds (#203); null for a log that measures one thing only"`
	CreatedAt       string   `json:"createdAt"`
	UpdatedAt       string   `json:"updatedAt"`
}

func toPracticeLogBody(l dbgen.PracticeLog) practiceLogBody {
	return practiceLogBody{
		ID:              pgUUID(l.ID),
		SessionID:       pgUUIDOptional(l.SessionID),
		TrickID:         pgUUID(l.TrickID),
		Metric:          string(l.Metric),
		Grain:           string(l.Grain),
		Attempts:        l.Attempts,
		SumValue:        pgNumeric(l.SumValue),
		MaxValue:        pgNumeric(l.MaxValue),
		MinValue:        pgNumeric(l.MinValue),
		PerformedAt:     pgTime(l.PerformedAt),
		Side:            handSideOptional(l.Side),
		DurationSeconds: pgNumeric(l.DurationSeconds),
		CreatedAt:       pgTime(l.CreatedAt),
		UpdatedAt:       pgTime(l.UpdatedAt),
	}
}

func registerPracticeRoutes(api huma.API, deps Deps, auth *service.AuthService) {
	tricks := service.NewTrickService(deps.Queries, deps.DB)
	sessions := service.NewPracticeSessionService(deps.Queries)
	logs := service.NewPracticeLogService(deps.Queries)
	reviews := service.NewReviewService(deps.DB, deps.Queries, tricks)

	huma.Post(api, "/practice-sessions", func(ctx context.Context, input *struct {
		Body struct {
			ID        string  `json:"id" doc:"Client-generated UUIDv7"`
			StartedAt string  `json:"startedAt" format:"date-time"`
			Location  *string `json:"location,omitempty"`
			Note      *string `json:"note,omitempty"`
		}
	}) (*struct{ Body practiceSessionBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseNewUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		startedAt, err := parseTime(input.Body.StartedAt)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		session, err := sessions.Create(ctx, user.ID, id, startedAt, input.Body.Location, input.Body.Note)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body practiceSessionBody }{Body: toPracticeSessionBody(session)}, nil
	}, requireAuth(api, auth))

	huma.Get(api, "/practice-sessions", func(ctx context.Context, _ *struct{}) (*struct{ Body []practiceSessionBody }, error) {
		user, _ := UserFromContext(ctx)
		list, err := sessions.List(ctx, user.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to list practice sessions", err)
		}
		body := make([]practiceSessionBody, len(list))
		for i, s := range list {
			body[i] = toPracticeSessionBody(s)
		}
		return &struct{ Body []practiceSessionBody }{Body: body}, nil
	}, requireAuth(api, auth))

	huma.Get(api, "/practice-sessions/{id}", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body practiceSessionBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		session, err := sessions.Get(ctx, user.ID, id)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body practiceSessionBody }{Body: toPracticeSessionBody(session)}, nil
	}, requireAuth(api, auth))

	huma.Get(api, "/practice-sessions/{id}/logs", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{ Body []practiceLogBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if _, err := sessions.Get(ctx, user.ID, id); err != nil {
			return nil, serviceErrStatus(err)
		}
		list, err := logs.ListBySession(ctx, id)
		if err != nil {
			return nil, huma.Error500InternalServerError("failed to list session logs", err)
		}
		body := make([]practiceLogBody, len(list))
		for i, l := range list {
			body[i] = toPracticeLogBody(l)
		}
		return &struct{ Body []practiceLogBody }{Body: body}, nil
	}, requireAuth(api, auth))

	// Logs made before the session was started, taken into it (#241).
	huma.Post(api, "/practice-sessions/{id}/logs", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			LogIDs []string `json:"logIds" minItems:"1" maxItems:"500" doc:"Logs of the user's that belong to no session"`
		}
	}) (*struct{ Body []practiceLogBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		logIDs := make([]pgtype.UUID, len(input.Body.LogIDs))
		for i, raw := range input.Body.LogIDs {
			if logIDs[i], err = parseUUID(raw); err != nil {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
		}
		list, err := sessions.AttachLogs(ctx, user.ID, id, logIDs)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		body := make([]practiceLogBody, len(list))
		for i, l := range list {
			body[i] = toPracticeLogBody(l)
		}
		return &struct{ Body []practiceLogBody }{Body: body}, nil
	}, requireAuth(api, auth))

	huma.Patch(api, "/practice-sessions/{id}/end", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			EndedAt string `json:"endedAt" format:"date-time"`
		}
	}) (*struct{ Body practiceSessionBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		endedAt, err := parseTime(input.Body.EndedAt)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		session, err := sessions.End(ctx, user.ID, id, endedAt)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		// Ending the session is where spaced repetition reads its
		// grades: every log is in by now, and the bar is measured over
		// the session as a whole. Grading again changes nothing, so a
		// retry of a failed end is safe, and a session whose logs are
		// corrected afterwards is not graded twice (docs/adr/0002).
		if _, err := reviews.GradeSession(ctx, user.ID, id); err != nil {
			return nil, huma.Error500InternalServerError("the session ended, but grading its tricks for review failed", err)
		}
		return &struct{ Body practiceSessionBody }{Body: toPracticeSessionBody(session)}, nil
	}, requireAuth(api, auth))

	for _, action := range []struct {
		path string
		do   func(context.Context, pgtype.UUID, pgtype.UUID, time.Time) (dbgen.PracticeSession, error)
	}{
		{"/practice-sessions/{id}/pause", sessions.Pause},
		{"/practice-sessions/{id}/resume", sessions.Resume},
	} {
		huma.Patch(api, action.path, func(ctx context.Context, input *struct {
			ID   string `path:"id"`
			Body struct {
				At string `json:"at" format:"date-time" doc:"When the session was paused or resumed"`
			}
		}) (*struct{ Body practiceSessionBody }, error) {
			user, _ := UserFromContext(ctx)
			id, err := parseUUID(input.ID)
			if err != nil {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
			at, err := parseTime(input.Body.At)
			if err != nil {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
			session, err := action.do(ctx, user.ID, id, at)
			if err != nil {
				return nil, serviceErrStatus(err)
			}
			return &struct{ Body practiceSessionBody }{Body: toPracticeSessionBody(session)}, nil
		}, requireAuth(api, auth))
	}

	huma.Patch(api, "/practice-sessions/{id}/times", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			StartedAt string  `json:"startedAt" format:"date-time"`
			EndedAt   *string `json:"endedAt,omitempty" format:"date-time" doc:"Required for an ended session, absent for a running one"`
		}
	}) (*struct{ Body practiceSessionBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		startedAt, err := parseTime(input.Body.StartedAt)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		var endedAt *time.Time
		if input.Body.EndedAt != nil {
			parsed, err := parseTime(*input.Body.EndedAt)
			if err != nil {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
			endedAt = &parsed
		}
		session, err := sessions.UpdateTimes(ctx, user.ID, id, startedAt, endedAt)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body practiceSessionBody }{Body: toPracticeSessionBody(session)}, nil
	}, requireAuth(api, auth))

	// Where and what a session is: the two fields it carries from the
	// moment it is planned, so this is the one session route a plan can
	// still be reached through. An omitted field is left alone and an
	// empty one is cleared, since each is edited from its own input.
	huma.Patch(api, "/practice-sessions/{id}", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			Location *string `json:"location,omitempty"`
			Note     *string `json:"note,omitempty"`
		}
	}) (*struct{ Body practiceSessionBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		session, err := sessions.UpdateDetails(ctx, user.ID, id, input.Body.Location, input.Body.Note)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body practiceSessionBody }{Body: toPracticeSessionBody(session)}, nil
	}, requireAuth(api, auth))

	// A session's constraints for training (#147), planned or running:
	// the filters its suggestions keep to. Omitted, or keeping nothing
	// out, clears them.
	huma.Put(api, "/practice-sessions/{id}/constraints", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			Constraints *service.TrickConstraints `json:"constraints,omitempty"`
		}
	}) (*struct{ Body practiceSessionBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		session, err := sessions.SetConstraints(ctx, user.ID, id, input.Body.Constraints)
		if err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{ Body practiceSessionBody }{Body: toPracticeSessionBody(session)}, nil
	}, requireAuth(api, auth))

	huma.Delete(api, "/practice-sessions/{id}", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := sessions.Delete(ctx, user.ID, id); err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))

	huma.Post(api, "/practice-logs", func(ctx context.Context, input *struct {
		Body struct {
			ID              string   `json:"id" doc:"Client-generated UUIDv7"`
			SessionID       *string  `json:"sessionId,omitempty"`
			TrickID         string   `json:"trickId"`
			Metric          string   `json:"metric" enum:"catches,duration"`
			Grain           string   `json:"grain" enum:"observation,summary"`
			Attempts        int32    `json:"attempts" minimum:"1"`
			SumValue        *float64 `json:"sumValue,omitempty"`
			MaxValue        *float64 `json:"maxValue,omitempty"`
			MinValue        *float64 `json:"minValue,omitempty"`
			PerformedAt     string   `json:"performedAt" format:"date-time"`
			Side            string   `json:"side,omitempty" enum:"left,right" doc:"The hand a one-sided (even period) pattern was done on"`
			DurationSeconds *float64 `json:"durationSeconds,omitempty" exclusiveMinimum:"0" doc:"On a catches log: the time the run took as well, in seconds, for a run measured both ways (#203)"`
		}
	}) (*struct{ Body practiceLogBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseNewUUID(input.Body.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		trickID, err := parseUUID(input.Body.TrickID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if _, err := tricks.GetReadable(ctx, user.ID, trickID); err != nil {
			return nil, serviceErrStatus(err)
		}
		var sessionID pgtype.UUID
		if input.Body.SessionID != nil {
			parsed, err := parseUUID(*input.Body.SessionID)
			if err != nil {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
			if _, err := sessions.Get(ctx, user.ID, parsed); err != nil {
				return nil, serviceErrStatus(err)
			}
			sessionID = parsed
		}
		performedAt, err := parseTime(input.Body.PerformedAt)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		log, err := logs.Create(ctx, user.ID, service.CreateLogParams{
			ID:              id,
			SessionID:       sessionID,
			TrickID:         trickID,
			Metric:          dbgen.Metric(input.Body.Metric),
			Grain:           dbgen.Grain(input.Body.Grain),
			Attempts:        input.Body.Attempts,
			SumValue:        input.Body.SumValue,
			MaxValue:        input.Body.MaxValue,
			MinValue:        input.Body.MinValue,
			PerformedAt:     performedAt,
			Side:            handSide(input.Body.Side),
			DurationSeconds: input.Body.DurationSeconds,
		})
		if err != nil {
			return nil, dbConstraintStatus(err)
		}
		return &struct{ Body practiceLogBody }{Body: toPracticeLogBody(log)}, nil
	}, requireAuth(api, auth))

	huma.Get(api, "/practice-logs", func(ctx context.Context, input *struct {
		TrickID     string `query:"trickId" doc:"Only this trick's logs; all of the user's logs without it"`
		Before      string `query:"before" format:"date-time" doc:"Without trickId: only logs performed before this time, for the next page"`
		Sessionless bool   `query:"sessionless" doc:"Without trickId: only the logs that belong to no session, oldest first, performed from after up to before"`
		After       string `query:"after" format:"date-time" doc:"With sessionless: only logs performed at or after this time"`
		Limit       int32  `query:"limit" default:"50" minimum:"1" maximum:"500"`
	}) (*struct{ Body []practiceLogBody }, error) {
		user, _ := UserFromContext(ctx)
		var list []dbgen.PracticeLog
		if input.Sessionless && input.TrickID == "" {
			before := time.Now().Add(24 * time.Hour)
			var after time.Time
			for _, bound := range []struct {
				raw string
				to  *time.Time
			}{{input.Before, &before}, {input.After, &after}} {
				if bound.raw == "" {
					continue
				}
				parsed, err := parseTime(bound.raw)
				if err != nil {
					return nil, huma.Error422UnprocessableEntity(err.Error())
				}
				*bound.to = parsed
			}
			var err error
			if list, err = logs.ListSessionless(ctx, user.ID, after, before, input.Limit); err != nil {
				return nil, huma.Error500InternalServerError("failed to list sessionless logs", err)
			}
		} else if input.TrickID == "" {
			before := time.Now().Add(24 * time.Hour)
			if input.Before != "" {
				parsed, err := parseTime(input.Before)
				if err != nil {
					return nil, huma.Error422UnprocessableEntity(err.Error())
				}
				before = parsed
			}
			var err error
			if list, err = logs.ListByUser(ctx, user.ID, before, input.Limit); err != nil {
				return nil, huma.Error500InternalServerError("failed to list logs", err)
			}
		} else {
			trickID, err := parseUUID(input.TrickID)
			if err != nil {
				return nil, huma.Error422UnprocessableEntity(err.Error())
			}
			if _, err := tricks.GetReadable(ctx, user.ID, trickID); err != nil {
				return nil, serviceErrStatus(err)
			}
			if list, err = logs.ListByTrick(ctx, user.ID, trickID, input.Limit); err != nil {
				return nil, huma.Error500InternalServerError("failed to list trick logs", err)
			}
		}
		body := make([]practiceLogBody, len(list))
		for i, l := range list {
			body[i] = toPracticeLogBody(l)
		}
		return &struct{ Body []practiceLogBody }{Body: body}, nil
	}, requireAuth(api, auth))

	huma.Patch(api, "/practice-logs/{id}", func(ctx context.Context, input *struct {
		ID   string `path:"id"`
		Body struct {
			Attempts        int32    `json:"attempts" minimum:"1"`
			SumValue        *float64 `json:"sumValue,omitempty"`
			MaxValue        *float64 `json:"maxValue,omitempty"`
			MinValue        *float64 `json:"minValue,omitempty"`
			PerformedAt     string   `json:"performedAt" format:"date-time"`
			DurationSeconds *float64 `json:"durationSeconds,omitempty" exclusiveMinimum:"0" doc:"On a catches log: the run's time; left out, the log measures catches only"`
		}
	}) (*struct{ Body practiceLogBody }, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		performedAt, err := parseTime(input.Body.PerformedAt)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		log, err := logs.Update(ctx, user.ID, id, service.UpdateLogParams{
			Attempts:        input.Body.Attempts,
			SumValue:        input.Body.SumValue,
			MaxValue:        input.Body.MaxValue,
			MinValue:        input.Body.MinValue,
			PerformedAt:     performedAt,
			DurationSeconds: input.Body.DurationSeconds,
		})
		if err != nil {
			if errors.Is(err, service.ErrNotFound) || errors.Is(err, service.ErrForbidden) {
				return nil, serviceErrStatus(err)
			}
			return nil, dbConstraintStatus(err)
		}
		return &struct{ Body practiceLogBody }{Body: toPracticeLogBody(log)}, nil
	}, requireAuth(api, auth))

	huma.Delete(api, "/practice-logs/{id}", func(ctx context.Context, input *struct {
		ID string `path:"id"`
	}) (*struct{}, error) {
		user, _ := UserFromContext(ctx)
		id, err := parseUUID(input.ID)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		if err := logs.Delete(ctx, user.ID, id); err != nil {
			return nil, serviceErrStatus(err)
		}
		return &struct{}{}, nil
	}, requireAuth(api, auth))

	// Every practice log as CSV, for keeping or analysing elsewhere.
	huma.Get(api, "/export/practice-logs.csv", func(ctx context.Context, _ *struct{}) (*struct {
		ContentType        string `header:"Content-Type"`
		ContentDisposition string `header:"Content-Disposition"`
		Body               []byte
	}, error,
	) {
		user, _ := UserFromContext(ctx)
		var buf bytes.Buffer
		if err := service.WritePracticeCSV(ctx, deps.Queries, user.ID, &buf); err != nil {
			return nil, huma.Error500InternalServerError("failed to export practice logs", err)
		}
		return &struct {
			ContentType        string `header:"Content-Type"`
			ContentDisposition string `header:"Content-Disposition"`
			Body               []byte
		}{
			ContentType:        "text/csv; charset=utf-8",
			ContentDisposition: fmt.Sprintf(`attachment; filename="go-juggle-practice-%s.csv"`, time.Now().Format(time.DateOnly)),
			Body:               buf.Bytes(),
		}, nil
	}, requireAuth(api, auth))
}
