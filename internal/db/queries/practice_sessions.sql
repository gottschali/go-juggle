-- name: CreatePracticeSession :one
-- A session that starts now: status 'active'. A session planned for
-- later goes through CreatePlannedSession instead. A replay of a create
-- (the id is there) returns no row, and the service reads the stored one.
INSERT INTO practice_session (id, user_id, status, started_at, location, note, created_at, created_by, updated_at, updated_by)
VALUES ($1, $2, 'active', $3, $4, $5, $6, $7, $6, $7)
ON CONFLICT (id) DO NOTHING
RETURNING *;

-- name: CreatePlannedSession :one
-- A plan: no start time yet, optionally for a given day. The "Up next"
-- queue is the one with no scheduled_for, which practice_session_up_next_idx
-- keeps unique per user.
INSERT INTO practice_session (id, user_id, status, scheduled_for, template_id, location, note, created_at, created_by, updated_at, updated_by)
VALUES ($1, $2, 'planned', $3, $4, $5, $6, $7, $8, $7, $8)
RETURNING *;

-- name: GetUpNextSession :one
SELECT * FROM practice_session
WHERE user_id = $1 AND status = 'planned' AND scheduled_for IS NULL AND deleted_at IS NULL;

-- name: ListPlannedSessions :many
-- Plans the user has not run yet: overdue and today first, then the rest
-- of the diary, then the undated "Up next".
SELECT * FROM practice_session
WHERE user_id = $1 AND status = 'planned' AND deleted_at IS NULL
ORDER BY scheduled_for ASC NULLS LAST, created_at ASC;

-- name: StartPlannedSession :one
-- Turns a plan into the running session.
UPDATE practice_session
SET status = 'active', started_at = sqlc.arg(started_at),
    updated_at = sqlc.arg(updated_at), updated_by = sqlc.arg(updated_by)
WHERE id = sqlc.arg(id) AND status = 'planned' AND deleted_at IS NULL
RETURNING *;

-- name: GetPracticeSession :one
SELECT * FROM practice_session WHERE id = $1 AND deleted_at IS NULL;

-- name: ListPracticeSessionsByUser :many
-- Sessions that actually happened, newest first. Plans have no
-- started_at to sort by and belong to ListPlannedSessions.
SELECT * FROM practice_session
WHERE user_id = $1 AND status <> 'planned' AND deleted_at IS NULL
ORDER BY started_at DESC;

-- name: EndPracticeSession :one
-- Ending a paused session closes its pause first. A session that has ended
-- is left alone (no row), so the first end wins even between two requests.
UPDATE practice_session
SET status = 'done',
    ended_at = sqlc.arg(ended_at),
    paused_seconds = paused_seconds + COALESCE(GREATEST(0, EXTRACT(EPOCH FROM sqlc.arg(ended_at) - paused_at))::integer, 0),
    paused_at = NULL,
    updated_at = sqlc.arg(updated_at), updated_by = sqlc.arg(updated_by)
WHERE id = sqlc.arg(id) AND deleted_at IS NULL AND ended_at IS NULL
RETURNING *;

-- name: PausePracticeSession :one
UPDATE practice_session SET paused_at = $2, updated_at = $3, updated_by = $4
WHERE id = $1 AND deleted_at IS NULL AND status = 'active' AND paused_at IS NULL
RETURNING *;

-- name: ResumePracticeSession :one
UPDATE practice_session
SET paused_seconds = paused_seconds + GREATEST(0, EXTRACT(EPOCH FROM sqlc.arg(resumed_at)::timestamptz - paused_at))::integer,
    paused_at = NULL,
    updated_at = sqlc.arg(updated_at), updated_by = sqlc.arg(updated_by)
WHERE id = sqlc.arg(id) AND deleted_at IS NULL AND status = 'active' AND paused_at IS NOT NULL
RETURNING *;

-- name: UpdatePlannedSessionSchedule :one
UPDATE practice_session SET scheduled_for = $2, updated_at = $3, updated_by = $4
WHERE id = $1 AND status = 'planned' AND deleted_at IS NULL
RETURNING *;

-- name: UpdatePracticeSessionDetails :one
UPDATE practice_session SET location = $2, note = $3, updated_at = $4, updated_by = $5
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeletePracticeSession :exec
UPDATE practice_session SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3 WHERE id = $1;

-- name: UpdatePracticeSessionTimes :one
UPDATE practice_session SET started_at = $2, ended_at = $3, updated_at = $4, updated_by = $5
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SetPracticeSessionConstraints :one
-- A session's constraints for training, planned or running; NULL clears them.
UPDATE practice_session
SET constraints = sqlc.narg(constraints), updated_at = sqlc.arg(updated_at), updated_by = sqlc.arg(updated_by)
WHERE id = sqlc.arg(id) AND deleted_at IS NULL
RETURNING *;
