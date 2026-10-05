package service

import (
	"context"
	"errors"
	"fmt"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// PracticeSessionService wraps practice_session CRUD, enforcing that only
// a session's owner can view or modify it.
type PracticeSessionService struct {
	q *dbgen.Queries
}

// NewPracticeSessionService constructs a PracticeSessionService.
func NewPracticeSessionService(q *dbgen.Queries) *PracticeSessionService {
	return &PracticeSessionService{q: q}
}

// Create starts a new practice session owned by owner.
func (s *PracticeSessionService) Create(ctx context.Context, owner, id pgtype.UUID, startedAt time.Time, location, note *string) (dbgen.PracticeSession, error) {
	now := requiredTimestamptz(time.Now())
	session, err := s.q.CreatePracticeSession(ctx, dbgen.CreatePracticeSessionParams{
		ID:        id,
		UserID:    owner,
		StartedAt: requiredTimestamptz(startedAt),
		Location:  optionalText(location),
		Note:      optionalText(note),
		CreatedAt: now,
		CreatedBy: owner,
	})
	if err != nil {
		return dbgen.PracticeSession{}, fmt.Errorf("practice session: create: %w", err)
	}
	return session, nil
}

// List lists a user's live practice sessions, most recent first.
func (s *PracticeSessionService) List(ctx context.Context, owner pgtype.UUID) ([]dbgen.PracticeSession, error) {
	list, err := s.q.ListPracticeSessionsByUser(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("practice session: list: %w", err)
	}
	return list, nil
}

// Get fetches a practice session, confirming owner owns it.
func (s *PracticeSessionService) Get(ctx context.Context, owner, id pgtype.UUID) (dbgen.PracticeSession, error) {
	return s.getOwned(ctx, owner, id)
}

// End records a session's end time.
func (s *PracticeSessionService) End(ctx context.Context, owner, id pgtype.UUID, endedAt time.Time) (dbgen.PracticeSession, error) {
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return dbgen.PracticeSession{}, err
	}
	updated, err := s.q.EndPracticeSession(ctx, dbgen.EndPracticeSessionParams{
		ID:        id,
		EndedAt:   requiredTimestamptz(endedAt),
		UpdatedAt: requiredTimestamptz(time.Now()),
		UpdatedBy: owner,
	})
	if err != nil {
		return dbgen.PracticeSession{}, fmt.Errorf("practice session: end: %w", err)
	}
	return updated, nil
}

// ErrSessionEnded is returned for pausing or resuming a session that has
// already ended.
var ErrSessionEnded = errors.New("practice session has already ended")

// Pause pauses a running session at pausedAt. Pausing a paused session
// changes nothing.
func (s *PracticeSessionService) Pause(ctx context.Context, owner, id pgtype.UUID, pausedAt time.Time) (dbgen.PracticeSession, error) {
	current, err := s.getOwned(ctx, owner, id)
	if err != nil {
		return dbgen.PracticeSession{}, err
	}
	if current.EndedAt.Valid {
		return dbgen.PracticeSession{}, ErrSessionEnded
	}
	if current.PausedAt.Valid {
		return current, nil
	}
	if pausedAt.Before(current.StartedAt.Time) {
		pausedAt = current.StartedAt.Time
	}
	updated, err := s.q.PausePracticeSession(ctx, dbgen.PausePracticeSessionParams{
		ID:        id,
		PausedAt:  requiredTimestamptz(pausedAt),
		UpdatedAt: requiredTimestamptz(time.Now()),
		UpdatedBy: owner,
	})
	if err != nil {
		return dbgen.PracticeSession{}, fmt.Errorf("practice session: pause: %w", err)
	}
	return updated, nil
}

// Resume resumes a paused session at resumedAt, adding the pause to the
// session's paused time. Resuming a running session changes nothing.
func (s *PracticeSessionService) Resume(ctx context.Context, owner, id pgtype.UUID, resumedAt time.Time) (dbgen.PracticeSession, error) {
	current, err := s.getOwned(ctx, owner, id)
	if err != nil {
		return dbgen.PracticeSession{}, err
	}
	if current.EndedAt.Valid {
		return dbgen.PracticeSession{}, ErrSessionEnded
	}
	if !current.PausedAt.Valid {
		return current, nil
	}
	updated, err := s.q.ResumePracticeSession(ctx, dbgen.ResumePracticeSessionParams{
		ID:        id,
		ResumedAt: requiredTimestamptz(resumedAt),
		UpdatedAt: requiredTimestamptz(time.Now()),
		UpdatedBy: owner,
	})
	if err != nil {
		return dbgen.PracticeSession{}, fmt.Errorf("practice session: resume: %w", err)
	}
	return updated, nil
}

// UpdateDetails updates a session's location/note.
func (s *PracticeSessionService) UpdateDetails(ctx context.Context, owner, id pgtype.UUID, location, note *string) (dbgen.PracticeSession, error) {
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return dbgen.PracticeSession{}, err
	}
	updated, err := s.q.UpdatePracticeSessionDetails(ctx, dbgen.UpdatePracticeSessionDetailsParams{
		ID:        id,
		Location:  optionalText(location),
		Note:      optionalText(note),
		UpdatedAt: requiredTimestamptz(time.Now()),
		UpdatedBy: owner,
	})
	if err != nil {
		return dbgen.PracticeSession{}, fmt.Errorf("practice session: update: %w", err)
	}
	return updated, nil
}

// ErrSessionNotEmpty is returned for deleting a session that still has
// logs: a session is only deleted once it's empty, so no practice is lost
// with it.
var ErrSessionNotEmpty = errors.New("practice session still has logs; delete them first")

// Delete soft-deletes a practice session owner owns. Only an empty session
// (no live logs) can be deleted.
func (s *PracticeSessionService) Delete(ctx context.Context, owner, id pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return err
	}
	hasLogs, err := s.q.SessionHasLogs(ctx, id)
	if err != nil {
		return fmt.Errorf("practice session: check logs: %w", err)
	}
	if hasLogs {
		return ErrSessionNotEmpty
	}
	now := requiredTimestamptz(time.Now())
	if err := s.q.SoftDeletePracticeSession(ctx, dbgen.SoftDeletePracticeSessionParams{
		ID:        id,
		DeletedAt: now,
		DeletedBy: owner,
	}); err != nil {
		return fmt.Errorf("practice session: delete: %w", err)
	}
	return nil
}

func (s *PracticeSessionService) getOwned(ctx context.Context, owner, id pgtype.UUID) (dbgen.PracticeSession, error) {
	session, err := s.q.GetPracticeSession(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return dbgen.PracticeSession{}, ErrNotFound
		}
		return dbgen.PracticeSession{}, fmt.Errorf("practice session: get: %w", err)
	}
	if session.UserID != owner {
		return dbgen.PracticeSession{}, ErrForbidden
	}
	return session, nil
}

// PracticeLogService wraps practice_log CRUD, enforcing that only a log's
// owner can view or modify it. Callers are responsible for verifying that
// TrickID (and SessionID, if set) belong to owner before calling Create --
// the handler layer does this via TrickService/PracticeSessionService, the
// same way tag_handlers.go verifies trick ownership before touching
// trick_tags.
type PracticeLogService struct {
	q *dbgen.Queries
}

// NewPracticeLogService constructs a PracticeLogService.
func NewPracticeLogService(q *dbgen.Queries) *PracticeLogService {
	return &PracticeLogService{q: q}
}

// CreateLogParams mirrors practice_log's hybrid-grain columns. SessionID
// is the zero pgtype.UUID{} (Valid=false) for a standalone log.
type CreateLogParams struct {
	ID          pgtype.UUID
	SessionID   pgtype.UUID
	TrickID     pgtype.UUID
	Metric      dbgen.Metric
	Grain       dbgen.Grain
	Attempts    int32
	SumValue    *float64
	MaxValue    *float64
	MinValue    *float64
	PerformedAt time.Time
}

// Create adds a practice log row owned by owner. Constraint/trigger
// violations (bad grain, mixed grain, denorm mismatch, ...) surface as the
// underlying *pgconn.PgError; the handler layer maps those to 422s.
func (s *PracticeLogService) Create(ctx context.Context, owner pgtype.UUID, p CreateLogParams) (dbgen.PracticeLog, error) {
	sumValue, err := optionalNumericFromFloat64(p.SumValue)
	if err != nil {
		return dbgen.PracticeLog{}, fmt.Errorf("practice log: sum_value: %w", err)
	}
	maxValue, err := optionalNumericFromFloat64(p.MaxValue)
	if err != nil {
		return dbgen.PracticeLog{}, fmt.Errorf("practice log: max_value: %w", err)
	}
	minValue, err := optionalNumericFromFloat64(p.MinValue)
	if err != nil {
		return dbgen.PracticeLog{}, fmt.Errorf("practice log: min_value: %w", err)
	}
	now := requiredTimestamptz(time.Now())
	log, err := s.q.CreateLog(ctx, dbgen.CreateLogParams{
		ID:          p.ID,
		UserID:      owner,
		SessionID:   p.SessionID,
		TrickID:     p.TrickID,
		Metric:      p.Metric,
		Grain:       p.Grain,
		Attempts:    p.Attempts,
		SumValue:    sumValue,
		MaxValue:    maxValue,
		MinValue:    minValue,
		PerformedAt: requiredTimestamptz(p.PerformedAt),
		CreatedAt:   now,
		CreatedBy:   owner,
	})
	if err != nil {
		return dbgen.PracticeLog{}, fmt.Errorf("practice log: create: %w", err)
	}
	return log, nil
}

// ListBySession lists a session's live logs, in performed_at order.
// SessionID ownership is verified by the caller (see the type doc).
func (s *PracticeLogService) ListBySession(ctx context.Context, sessionID pgtype.UUID) ([]dbgen.PracticeLog, error) {
	list, err := s.q.ListLogsBySession(ctx, sessionID)
	if err != nil {
		return nil, fmt.Errorf("practice log: list by session: %w", err)
	}
	return list, nil
}

// ListByTrick lists a user's most recent logs for a trick.
func (s *PracticeLogService) ListByTrick(ctx context.Context, owner, trickID pgtype.UUID, limit int32) ([]dbgen.PracticeLog, error) {
	list, err := s.q.ListLogsByTrick(ctx, dbgen.ListLogsByTrickParams{TrickID: trickID, UserID: owner, Limit: limit})
	if err != nil {
		return nil, fmt.Errorf("practice log: list by trick: %w", err)
	}
	return list, nil
}

// UpdateLogParams edits the recorded values of an existing log row.
type UpdateLogParams struct {
	Attempts    int32
	SumValue    *float64
	MaxValue    *float64
	MinValue    *float64
	PerformedAt time.Time
}

// Update edits a log owner owns.
func (s *PracticeLogService) Update(ctx context.Context, owner, id pgtype.UUID, p UpdateLogParams) (dbgen.PracticeLog, error) {
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return dbgen.PracticeLog{}, err
	}
	sumValue, err := optionalNumericFromFloat64(p.SumValue)
	if err != nil {
		return dbgen.PracticeLog{}, fmt.Errorf("practice log: sum_value: %w", err)
	}
	maxValue, err := optionalNumericFromFloat64(p.MaxValue)
	if err != nil {
		return dbgen.PracticeLog{}, fmt.Errorf("practice log: max_value: %w", err)
	}
	minValue, err := optionalNumericFromFloat64(p.MinValue)
	if err != nil {
		return dbgen.PracticeLog{}, fmt.Errorf("practice log: min_value: %w", err)
	}
	updated, err := s.q.UpdateLog(ctx, dbgen.UpdateLogParams{
		ID:          id,
		Attempts:    p.Attempts,
		SumValue:    sumValue,
		MaxValue:    maxValue,
		MinValue:    minValue,
		PerformedAt: requiredTimestamptz(p.PerformedAt),
		UpdatedAt:   requiredTimestamptz(time.Now()),
		UpdatedBy:   owner,
	})
	if err != nil {
		return dbgen.PracticeLog{}, fmt.Errorf("practice log: update: %w", err)
	}
	return updated, nil
}

// Delete soft-deletes a log owner owns.
func (s *PracticeLogService) Delete(ctx context.Context, owner, id pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return err
	}
	now := requiredTimestamptz(time.Now())
	if err := s.q.SoftDeleteLog(ctx, dbgen.SoftDeleteLogParams{
		ID:        id,
		DeletedAt: now,
		DeletedBy: owner,
	}); err != nil {
		return fmt.Errorf("practice log: delete: %w", err)
	}
	return nil
}

func (s *PracticeLogService) getOwned(ctx context.Context, owner, id pgtype.UUID) (dbgen.PracticeLog, error) {
	log, err := s.q.GetLog(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return dbgen.PracticeLog{}, ErrNotFound
		}
		return dbgen.PracticeLog{}, fmt.Errorf("practice log: get: %w", err)
	}
	if log.UserID != owner {
		return dbgen.PracticeLog{}, ErrForbidden
	}
	return log, nil
}
