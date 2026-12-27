package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// PracticeSessionService wraps practice_session CRUD, enforcing that only
// a session's owner can view or modify it.
type PracticeSessionService struct {
	db TxBeginner
	q  *dbgen.Queries
}

// NewPracticeSessionService constructs a PracticeSessionService. db is
// only used by End, to end a session and grade it atomically.
func NewPracticeSessionService(db TxBeginner, q *dbgen.Queries) *PracticeSessionService {
	return &PracticeSessionService{db: db, q: q}
}

// Create starts a new practice session owned by owner.
func (s *PracticeSessionService) Create(ctx context.Context, owner, id pgtype.UUID, startedAt time.Time, location, note *string) (dbgen.PracticeSession, error) {
	return s.create(ctx, owner, id, startedAt, nil, location, note, nil, nil, nil)
}

// CreatePast records a completed session, with an optional pin, in one write.
func (s *PracticeSessionService) CreatePast(ctx context.Context, owner, id pgtype.UUID, startedAt, endedAt time.Time, location, note, mapTag *string, latitude, longitude *float64) (dbgen.PracticeSession, error) {
	return s.create(ctx, owner, id, startedAt, &endedAt, location, note, mapTag, latitude, longitude)
}

func (s *PracticeSessionService) create(ctx context.Context, owner, id pgtype.UUID, startedAt time.Time, endedAt *time.Time, location, note, mapTag *string, latitude, longitude *float64) (dbgen.PracticeSession, error) {
	if err := checkSessionTimes(startedAt, endedAt, time.Now()); err != nil {
		return dbgen.PracticeSession{}, err
	}
	now := requiredTimestamptz(time.Now())
	params := dbgen.CreatePracticeSessionParams{
		ID:        id,
		UserID:    owner,
		StartedAt: requiredTimestamptz(startedAt),
		Location:  optionalText(location),
		Note:      optionalText(note),
		CreatedAt: now,
		CreatedBy: owner,
	}
	if endedAt != nil {
		params.EndedAt = requiredTimestamptz(*endedAt)
	}
	if latitude != nil && longitude != nil {
		params.Latitude = pgtype.Float8{Float64: *latitude, Valid: true}
		params.Longitude = pgtype.Float8{Float64: *longitude, Valid: true}
	}
	if mapTag != nil {
		tag := strings.TrimSpace(*mapTag)
		params.MapTag = nonEmptyText(&tag)
	}
	session, err := s.q.CreatePracticeSession(ctx, params)
	if errors.Is(err, pgx.ErrNoRows) {
		// The id is taken: a replay of this create if it is the owner's
		// session, which is answered with the stored row.
		return s.replayed(ctx, owner, id)
	}
	if err != nil {
		return dbgen.PracticeSession{}, fmt.Errorf("practice session: create: %w", err)
	}
	return session, nil
}

// replayed is the stored session a create with id was a replay of. The id
// belonging to someone else's row, a plan or a deleted session is
// ErrIDTaken, which says nothing about that row.
func (s *PracticeSessionService) replayed(ctx context.Context, owner, id pgtype.UUID) (dbgen.PracticeSession, error) {
	stored, err := s.getOwned(ctx, owner, id)
	if errors.Is(err, ErrNotFound) || errors.Is(err, ErrForbidden) {
		return dbgen.PracticeSession{}, ErrIDTaken
	}
	return stored, err
}

// ErrIDTaken is returned for a create whose client-minted id is already
// used by a row that is not the caller's to replay.
var ErrIDTaken = errors.New("that id is already in use")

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

// End records a session's end time and grades its tricks for review, in
// one transaction: ending is where spaced repetition reads its grades,
// since every log is in by now and the bar is measured over the session
// as a whole. If grading fails the session stays open, so a retry ends
// it as if for the first time. The first end wins: ending an ended
// session again keeps its end time (PATCH .../times moves it on purpose),
// so a queued end from a device that was offline is stale. It grades
// only the tricks not yet graded from the session, so a session whose
// logs were corrected afterwards is not graded twice.
func (s *PracticeSessionService) End(ctx context.Context, owner, id pgtype.UUID, endedAt time.Time) (dbgen.PracticeSession, error) {
	var updated dbgen.PracticeSession
	err := inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		current, err := (&PracticeSessionService{q: q}).getOwned(ctx, owner, id)
		if err != nil {
			return err
		}
		if current.EndedAt.Valid {
			updated = current
			_, err = gradeSession(ctx, q, owner, updated)
			return err
		}
		if err := checkSessionTimes(current.StartedAt.Time, &endedAt, time.Now()); err != nil {
			return err
		}
		updated, err = q.EndPracticeSession(ctx, dbgen.EndPracticeSessionParams{
			ID:        id,
			EndedAt:   requiredTimestamptz(endedAt),
			UpdatedAt: requiredTimestamptz(time.Now()),
			UpdatedBy: owner,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			// Ended by a request that got in between: that end stands.
			updated, err = (&PracticeSessionService{q: q}).getOwned(ctx, owner, id)
			if err != nil {
				return err
			}
		} else if err != nil {
			return fmt.Errorf("practice session: end: %w", err)
		}
		_, err = gradeSession(ctx, q, owner, updated)
		return err
	})
	if err != nil {
		return dbgen.PracticeSession{}, err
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

// MaxSessionLength is the longest a practice session may last; the
// database enforces it too.
const MaxSessionLength = 24 * time.Hour

// ErrInvalidSessionTimes wraps why a session's start and end were refused.
var ErrInvalidSessionTimes = errors.New("invalid session times")

// UpdateTimes corrects when a session started and, for an ended one, when
// it ended. endedAt must be given exactly when the session has ended: a
// running session is ended through End.
func (s *PracticeSessionService) UpdateTimes(ctx context.Context, owner, id pgtype.UUID, startedAt time.Time, endedAt *time.Time) (dbgen.PracticeSession, error) {
	return s.Edit(ctx, owner, id, startedAt, endedAt, nil, nil)
}

// Edit corrects a session's times and optionally replaces its link and map tag.
func (s *PracticeSessionService) Edit(ctx context.Context, owner, id pgtype.UUID, startedAt time.Time, endedAt *time.Time, linkURL, mapTag *string) (dbgen.PracticeSession, error) {
	current, err := s.getOwned(ctx, owner, id)
	if err != nil {
		return dbgen.PracticeSession{}, err
	}
	if current.EndedAt.Valid != (endedAt != nil) {
		if endedAt == nil {
			return dbgen.PracticeSession{}, fmt.Errorf("%w: an ended session needs an end time", ErrInvalidSessionTimes)
		}
		return dbgen.PracticeSession{}, fmt.Errorf("%w: end a running session before setting its end time", ErrInvalidSessionTimes)
	}
	if err := checkSessionTimes(startedAt, endedAt, time.Now()); err != nil {
		return dbgen.PracticeSession{}, err
	}
	ended := pgtype.Timestamptz{}
	if endedAt != nil {
		ended = requiredTimestamptz(*endedAt)
	}
	link := pgtype.Text{}
	if linkURL != nil {
		link = pgtype.Text{String: strings.TrimSpace(*linkURL), Valid: true}
		if link.String != "" {
			validated, err := ValidateLinkURL(link.String)
			if err != nil {
				return dbgen.PracticeSession{}, err
			}
			link.String = validated
		}
	}
	tag := pgtype.Text{}
	if mapTag != nil {
		tag = pgtype.Text{String: strings.TrimSpace(*mapTag), Valid: true}
	}
	updated, err := s.q.UpdatePracticeSessionTimes(ctx, dbgen.UpdatePracticeSessionTimesParams{
		ID:        id,
		StartedAt: requiredTimestamptz(startedAt),
		EndedAt:   ended,
		LinkUrl:   link,
		MapTag:    tag,
		UpdatedAt: requiredTimestamptz(time.Now()),
		UpdatedBy: owner,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return dbgen.PracticeSession{}, fmt.Errorf("%w: the session changed while editing", ErrInvalidSessionTimes)
	}
	if err != nil {
		return dbgen.PracticeSession{}, fmt.Errorf("practice session: update times: %w", err)
	}
	return updated, nil
}

// checkSessionTimes mirrors the database's rules for a session's times,
// for a clear message before the write: no time in the future (with the
// same minute of slack for client clocks), the end after the start, and
// at most MaxSessionLength between them.
func checkSessionTimes(startedAt time.Time, endedAt *time.Time, now time.Time) error {
	slack := now.Add(time.Minute)
	switch {
	case startedAt.After(slack):
		return fmt.Errorf("%w: a session cannot start in the future", ErrInvalidSessionTimes)
	case endedAt == nil:
		return nil
	case endedAt.After(slack):
		return fmt.Errorf("%w: a session cannot end in the future", ErrInvalidSessionTimes)
	case !endedAt.After(startedAt):
		return fmt.Errorf("%w: a session has to end after it starts", ErrInvalidSessionTimes)
	case endedAt.Sub(startedAt) > MaxSessionLength:
		return fmt.Errorf("%w: a session can last at most a day", ErrInvalidSessionTimes)
	}
	return nil
}

// UpdateDetails updates a session's location and note. A nil field is
// left as it is and an empty one is cleared, the same patch semantics
// lists and templates use: the two fields are edited from separate
// inputs that save on their own, so sending one must not blank the other.
//
// A plan is reachable here, unlike the rest of /practice-sessions. The
// location and the note are the two fields a session carries from the
// moment it is planned -- CreatePlannedSession takes both -- and neither
// needs the session to have started, so a plan's "the gym, after work"
// stays editable right up until it is run.
func (s *PracticeSessionService) UpdateDetails(ctx context.Context, owner, id pgtype.UUID, location, note *string) (dbgen.PracticeSession, error) {
	session, err := s.getOwnedIncludingPlans(ctx, owner, id)
	if err != nil {
		return dbgen.PracticeSession{}, err
	}
	params := dbgen.UpdatePracticeSessionDetailsParams{
		ID:        id,
		Location:  session.Location,
		Note:      session.Note,
		UpdatedAt: requiredTimestamptz(time.Now()),
		UpdatedBy: owner,
	}
	if location != nil {
		params.Location = nonEmptyText(location)
	}
	if note != nil {
		params.Note = nonEmptyText(note)
	}
	updated, err := s.q.UpdatePracticeSessionDetails(ctx, params)
	if err != nil {
		return dbgen.PracticeSession{}, fmt.Errorf("practice session: update: %w", err)
	}
	return updated, nil
}

// SetConstraints sets what a session's suggestions keep to, planned
// or running. Nil, or constraints that keep nothing out, clears them.
func (s *PracticeSessionService) SetConstraints(
	ctx context.Context, owner, id pgtype.UUID, c *TrickConstraints,
) (dbgen.PracticeSession, error) {
	if _, err := s.getOwnedIncludingPlans(ctx, owner, id); err != nil {
		return dbgen.PracticeSession{}, err
	}
	raw, err := constraintsJSON(c)
	if err != nil {
		return dbgen.PracticeSession{}, err
	}
	updated, err := s.q.SetPracticeSessionConstraints(ctx, dbgen.SetPracticeSessionConstraintsParams{
		ID: id, Constraints: raw, UpdatedAt: requiredTimestamptz(time.Now()), UpdatedBy: owner,
	})
	if err != nil {
		return dbgen.PracticeSession{}, fmt.Errorf("practice session: set constraints: %w", err)
	}
	return updated, nil
}

// Constraints are the training constraints of owner's session id, planned
// or running; nil when it has none.
func (s *PracticeSessionService) Constraints(ctx context.Context, owner, id pgtype.UUID) (*TrickConstraints, error) {
	session, err := s.getOwnedIncludingPlans(ctx, owner, id)
	if err != nil {
		return nil, err
	}
	return ParseConstraints(session.Constraints)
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

// ErrLogInOtherSession is returned when attaching a log that already
// belongs to a different session: moving logs between sessions is not
// what attaching is for.
var ErrLogInOtherSession = errors.New("practice log already belongs to another session")

// ErrLogConflict is returned for a log practice_log_guard refuses: for one
// trick and measure, a session (or the practice outside of any) holds
// either single runs or one summary.
var ErrLogConflict = errors.New("a session holds either single runs of a trick or one summary of them, not both")

// AttachLogs moves logs owner made without a session into session id,
// for practice logged before the session was started. Every log must be
// owner's; one already in this session is skipped, one in another
// session is ErrLogInOtherSession. All of them go in or none do, and a
// log the session cannot take (a summary beside its observations of the
// same trick) is ErrLogConflict. Returns the logs that were attached.
func (s *PracticeSessionService) AttachLogs(ctx context.Context, owner, id pgtype.UUID, logIDs []pgtype.UUID) ([]dbgen.PracticeLog, error) {
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return nil, err
	}
	var toAttach []pgtype.UUID
	for _, logID := range logIDs {
		log, err := s.q.GetLog(ctx, logID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, ErrNotFound
			}
			return nil, fmt.Errorf("practice session: get log: %w", err)
		}
		if log.UserID != owner {
			return nil, ErrForbidden
		}
		switch {
		case !log.SessionID.Valid:
			toAttach = append(toAttach, logID)
		case log.SessionID != id:
			return nil, ErrLogInOtherSession
		}
	}
	if len(toAttach) == 0 {
		return []dbgen.PracticeLog{}, nil
	}
	attached, err := s.q.AttachLogsToSession(ctx, dbgen.AttachLogsToSessionParams{
		SessionID: id,
		UpdatedAt: requiredTimestamptz(time.Now()),
		UserID:    owner,
		Ids:       toAttach,
	})
	if err != nil {
		return nil, dbError("practice session: attach logs", err)
	}
	return attached, nil
}

func (s *PracticeSessionService) getOwned(ctx context.Context, owner, id pgtype.UUID) (dbgen.PracticeSession, error) {
	session, err := s.getOwnedIncludingPlans(ctx, owner, id)
	if err != nil {
		return dbgen.PracticeSession{}, err
	}
	if session.Status == dbgen.SessionStatusPlanned {
		// /practice-sessions is sessions that happened. A plan has no
		// started_at to render and nothing to pause, end or retime, and
		// it has its own endpoints; reaching it here is a 404 rather
		// than a session whose start time reads as the zero date.
		return dbgen.PracticeSession{}, ErrNotFound
	}
	return session, nil
}

// getOwnedIncludingPlans is getOwned without the "a plan is not a
// session" rule, for the few things a plan and a session share.
func (s *PracticeSessionService) getOwnedIncludingPlans(ctx context.Context, owner, id pgtype.UUID) (dbgen.PracticeSession, error) {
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
// owner can view or modify it, that a log is of a trick its owner may read
// (TrickService.GetReadable), and that a log goes only into a session its
// owner owns.
type PracticeLogService struct {
	db       TxBeginner
	q        *dbgen.Queries
	sessions *PracticeSessionService
}

// NewPracticeLogService constructs a PracticeLogService.
func NewPracticeLogService(q *dbgen.Queries, db TxBeginner) *PracticeLogService {
	// The log service only checks session ownership, which needs no
	// transaction.
	return &PracticeLogService{db: db, q: q, sessions: &PracticeSessionService{q: q}}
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
	// Side is the hand a one-sided pattern was done on, if said.
	Side dbgen.NullHandSide
	// Prop is what the log was juggled with, if said; a log that does
	// not say counts as its trick's prop.
	Prop dbgen.NullPropKind
	// DurationSeconds is the time a catches log's run took, when it was
	// measured both ways: what the user's own rate is read from.
	// Nil for a log that measures one thing only.
	DurationSeconds *float64
	// PyramidRunID and PyramidRow say which pyramid run and row (0 the
	// base) a made rep or a top run was logged in; unset otherwise.
	PyramidRunID pgtype.UUID
	PyramidRow   *int16
}

// ErrInvalidLog wraps why a log's values were refused.
var ErrInvalidLog = errors.New("invalid practice log")

// checkLogShape mirrors practice_log's CHECK constraints on how a log's
// values fit together, for a clear message before the write.
func checkLogShape(metric dbgen.Metric, grain dbgen.Grain, attempts int32, durationSeconds *float64) error {
	if grain == dbgen.GrainObservation && attempts != 1 {
		return fmt.Errorf("%w: a single run is one attempt", ErrInvalidLog)
	}
	if durationSeconds != nil && metric != dbgen.MetricCatches {
		return fmt.Errorf("%w: only a catches log records the run's time as well", ErrInvalidLog)
	}
	return nil
}

// Create adds a practice log row owned by owner, of a trick owner may read
// and in a session (if any) owner owns. A log the session cannot take
// beside the ones it holds is ErrLogConflict.
func (s *PracticeLogService) Create(ctx context.Context, owner pgtype.UUID, p CreateLogParams) (dbgen.PracticeLog, error) {
	if err := checkLogShape(p.Metric, p.Grain, p.Attempts, p.DurationSeconds); err != nil {
		return dbgen.PracticeLog{}, err
	}
	if p.Side.Valid && p.Side.HandSide != dbgen.HandSideLeft && p.Side.HandSide != dbgen.HandSideRight {
		return dbgen.PracticeLog{}, fmt.Errorf("%w: a log can name only one hand", ErrInvalidLog)
	}
	if _, err := readableTrick(ctx, s.q, owner, p.TrickID); err != nil {
		return dbgen.PracticeLog{}, err
	}
	if err := checkLogPyramid(ctx, s.q, owner, p); err != nil {
		return dbgen.PracticeLog{}, err
	}
	var session dbgen.PracticeSession
	if p.SessionID.Valid {
		var err error
		if session, err = s.sessions.getOwned(ctx, owner, p.SessionID); err != nil {
			return dbgen.PracticeLog{}, err
		}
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
	durationSeconds, err := optionalNumericFromFloat64(p.DurationSeconds)
	if err != nil {
		return dbgen.PracticeLog{}, fmt.Errorf("practice log: duration_seconds: %w", err)
	}
	now := requiredTimestamptz(time.Now())
	var log dbgen.PracticeLog
	err = inAccountTx(ctx, s.db, s.q, owner, func(q *dbgen.Queries, _ pgx.Tx) error {
		var err error
		if session.ID.Valid {
			session, err = q.LockPracticeSessionForLog(ctx, dbgen.LockPracticeSessionForLogParams{
				ID: session.ID, UserID: owner,
			})
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			if err != nil {
				return fmt.Errorf("practice log: lock session: %w", err)
			}
		}
		log, err = q.CreateLog(ctx, dbgen.CreateLogParams{
			ID:              p.ID,
			UserID:          owner,
			SessionID:       p.SessionID,
			TrickID:         p.TrickID,
			Metric:          p.Metric,
			Grain:           p.Grain,
			Attempts:        p.Attempts,
			SumValue:        sumValue,
			MaxValue:        maxValue,
			MinValue:        minValue,
			PerformedAt:     requiredTimestamptz(p.PerformedAt),
			CreatedAt:       now,
			CreatedBy:       owner,
			Side:            p.Side,
			DurationSeconds: durationSeconds,
			Prop:            p.Prop,
			PyramidRunID:    p.PyramidRunID,
			PyramidRow:      optionalInt2(p.PyramidRow),
		})
		if err != nil || session.Status != dbgen.SessionStatusActive || p.PerformedAt.Before(session.StartedAt.Time) {
			return err
		}
		return rememberLoggedTrickInPlan(ctx, q, log)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		// The id is taken: a replay of this create if it is the owner's
		// log, which is answered with the stored row.
		stored, err := s.getOwned(ctx, owner, p.ID)
		if errors.Is(err, ErrNotFound) || errors.Is(err, ErrForbidden) {
			return dbgen.PracticeLog{}, ErrIDTaken
		}
		if err != nil {
			return dbgen.PracticeLog{}, err
		}
		// The first attempt may have stored the log and failed to grade it.
		if session.EndedAt.Valid {
			if _, err := gradeSession(ctx, s.q, owner, session); err != nil {
				return dbgen.PracticeLog{}, err
			}
		}
		return stored, nil
	}
	if err != nil {
		return dbgen.PracticeLog{}, dbError("practice log: create", err)
	}
	if session.EndedAt.Valid {
		// Throws that came in after the end (logged offline, synced
		// later) belong to the session: grade a trick only they practised.
		if _, err := gradeSession(ctx, s.q, owner, session); err != nil {
			return dbgen.PracticeLog{}, err
		}
	}
	return log, nil
}

func rememberLoggedTrickInPlan(ctx context.Context, q *dbgen.Queries, log dbgen.PracticeLog) error {
	hasTrick, err := q.PlanContainsTrick(ctx, dbgen.PlanContainsTrickParams{
		SessionID: log.SessionID, TrickID: log.TrickID,
	})
	if err != nil {
		return fmt.Errorf("practice log: check session plan: %w", err)
	}
	if hasTrick {
		return nil
	}
	_, err = appendPlanItem(ctx, q, dbgen.CreatePlanItemParams{
		ID: newV7(), SessionID: log.SessionID, Kind: dbgen.PlanItemKindTrick,
		TrickID: log.TrickID, CreatedAt: log.CreatedAt, CreatedBy: log.UserID,
	})
	if err != nil {
		return fmt.Errorf("practice log: add trick to session plan: %w", err)
	}
	return nil
}

// ListBySession lists the live logs of a session owner owns, in
// performed_at order.
func (s *PracticeLogService) ListBySession(ctx context.Context, owner, sessionID pgtype.UUID) ([]dbgen.PracticeLog, error) {
	if _, err := s.sessions.getOwned(ctx, owner, sessionID); err != nil {
		return nil, err
	}
	list, err := s.q.ListLogsBySession(ctx, sessionID)
	if err != nil {
		return nil, fmt.Errorf("practice log: list by session: %w", err)
	}
	return list, nil
}

// ListByTrick lists owner's most recent logs for a trick owner may read.
func (s *PracticeLogService) ListByTrick(ctx context.Context, owner, trickID pgtype.UUID, limit int32) ([]dbgen.PracticeLog, error) {
	if _, err := readableTrick(ctx, s.q, owner, trickID); err != nil {
		return nil, err
	}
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
	// DurationSeconds is the run's time on a catches log measured both
	// ways; nil leaves the log measuring one thing.
	DurationSeconds *float64
	// Prop is what the log was juggled with, written as sent; unset, it
	// counts as its trick's (doc/adr/0014).
	Prop dbgen.NullPropKind
}

// ListByUser lists a page of owner's logs, newest first, that come
// after the log performed at before with id beforeID in that order. The
// next page passes the last log's time and id, as logs can share a time;
// an invalid beforeID takes every log performed before the time. offset
// skips that many logs from there.
func (s *PracticeLogService) ListByUser(ctx context.Context, owner pgtype.UUID, before time.Time, beforeID pgtype.UUID, limit, offset int32) ([]dbgen.PracticeLog, error) {
	// The nil UUID sorts before every other, so no log at the time is taken.
	beforeID.Valid = true
	list, err := s.q.ListLogsByUser(ctx, dbgen.ListLogsByUserParams{
		UserID: owner, Before: requiredTimestamptz(before), BeforeID: beforeID, RowLimit: limit, RowOffset: offset,
	})
	if err != nil {
		return nil, fmt.Errorf("practice log: list by user: %w", err)
	}
	return list, nil
}

// ListSessionless lists owner's logs that belong to no session,
// performed in [after, before), oldest first.
func (s *PracticeLogService) ListSessionless(ctx context.Context, owner pgtype.UUID, after, before time.Time, limit int32) ([]dbgen.PracticeLog, error) {
	list, err := s.q.ListSessionlessLogsByUser(ctx, dbgen.ListSessionlessLogsByUserParams{
		UserID: owner, After: requiredTimestamptz(after), Before: requiredTimestamptz(before), RowLimit: limit,
	})
	if err != nil {
		return nil, fmt.Errorf("practice log: list sessionless: %w", err)
	}
	return list, nil
}

// Update edits a log owner owns.
func (s *PracticeLogService) Update(ctx context.Context, owner, id pgtype.UUID, p UpdateLogParams) (dbgen.PracticeLog, error) {
	current, err := s.getOwned(ctx, owner, id)
	if err != nil {
		return dbgen.PracticeLog{}, err
	}
	if err := checkLogShape(current.Metric, current.Grain, p.Attempts, p.DurationSeconds); err != nil {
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
	durationSeconds, err := optionalNumericFromFloat64(p.DurationSeconds)
	if err != nil {
		return dbgen.PracticeLog{}, fmt.Errorf("practice log: duration_seconds: %w", err)
	}
	var updated dbgen.PracticeLog
	// Together, since a repeat no longer sees that the log waited.
	err = inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		var err error
		updated, err = q.UpdateLog(ctx, dbgen.UpdateLogParams{
			ID:              id,
			Attempts:        p.Attempts,
			SumValue:        sumValue,
			MaxValue:        maxValue,
			MinValue:        minValue,
			PerformedAt:     requiredTimestamptz(p.PerformedAt),
			UpdatedAt:       requiredTimestamptz(time.Now()),
			UpdatedBy:       owner,
			DurationSeconds: durationSeconds,
			Prop:            p.Prop,
		})
		if err != nil {
			return dbError("practice log: update", err)
		}
		if current.BestUnconfirmed {
			return gradeSessionOf(ctx, q, owner, updated)
		}
		return nil
	})
	if err != nil {
		return dbgen.PracticeLog{}, err
	}
	return updated, nil
}

// Delete soft-deletes a log owner owns.
func (s *PracticeLogService) Delete(ctx context.Context, owner, id pgtype.UUID) error {
	log, err := s.getOwned(ctx, owner, id)
	if err != nil {
		return err
	}
	now := requiredTimestamptz(time.Now())
	return inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		if err := q.SoftDeleteLog(ctx, dbgen.SoftDeleteLogParams{
			ID:        id,
			DeletedAt: now,
			DeletedBy: owner,
		}); err != nil {
			return fmt.Errorf("practice log: delete: %w", err)
		}
		if log.BestUnconfirmed {
			return gradeSessionOf(ctx, q, owner, log)
		}
		return nil
	})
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
