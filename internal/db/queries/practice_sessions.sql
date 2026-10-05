-- name: CreatePracticeSession :one
INSERT INTO practice_session (id, user_id, started_at, location, note, created_at, created_by, updated_at, updated_by)
VALUES ($1, $2, $3, $4, $5, $6, $7, $6, $7)
RETURNING *;

-- name: GetPracticeSession :one
SELECT * FROM practice_session WHERE id = $1 AND deleted_at IS NULL;

-- name: ListPracticeSessionsByUser :many
SELECT * FROM practice_session WHERE user_id = $1 AND deleted_at IS NULL ORDER BY started_at DESC;

-- name: EndPracticeSession :one
-- Ending a paused session closes its pause first.
UPDATE practice_session
SET ended_at = sqlc.arg(ended_at),
    paused_seconds = paused_seconds + COALESCE(GREATEST(0, EXTRACT(EPOCH FROM sqlc.arg(ended_at) - paused_at))::integer, 0),
    paused_at = NULL,
    updated_at = sqlc.arg(updated_at), updated_by = sqlc.arg(updated_by)
WHERE id = sqlc.arg(id) AND deleted_at IS NULL
RETURNING *;

-- name: PausePracticeSession :one
UPDATE practice_session SET paused_at = $2, updated_at = $3, updated_by = $4
WHERE id = $1 AND deleted_at IS NULL AND ended_at IS NULL AND paused_at IS NULL
RETURNING *;

-- name: ResumePracticeSession :one
UPDATE practice_session
SET paused_seconds = paused_seconds + GREATEST(0, EXTRACT(EPOCH FROM sqlc.arg(resumed_at)::timestamptz - paused_at))::integer,
    paused_at = NULL,
    updated_at = sqlc.arg(updated_at), updated_by = sqlc.arg(updated_by)
WHERE id = sqlc.arg(id) AND deleted_at IS NULL AND ended_at IS NULL AND paused_at IS NOT NULL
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
