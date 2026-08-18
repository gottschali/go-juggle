-- name: CreatePracticeSession :one
INSERT INTO practice_session (id, user_id, started_at, location, note, created_at, created_by, updated_at, updated_by)
VALUES ($1, $2, $3, $4, $5, $6, $7, $6, $7)
RETURNING *;

-- name: GetPracticeSession :one
SELECT * FROM practice_session WHERE id = $1 AND deleted_at IS NULL;

-- name: ListPracticeSessionsByUser :many
SELECT * FROM practice_session WHERE user_id = $1 AND deleted_at IS NULL ORDER BY started_at DESC;

-- name: EndPracticeSession :one
UPDATE practice_session SET ended_at = $2, updated_at = $3, updated_by = $4
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: UpdatePracticeSessionDetails :one
UPDATE practice_session SET location = $2, note = $3, updated_at = $4, updated_by = $5
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeletePracticeSession :exec
UPDATE practice_session SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3 WHERE id = $1;
