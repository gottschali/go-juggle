-- name: CreateLog :one
INSERT INTO practice_log (
    id, user_id, session_id, trick_id, metric, grain, attempts,
    sum_value, max_value, min_value, successes, performed_at,
    created_at, created_by, updated_at, updated_by
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $13, $14)
RETURNING *;

-- name: GetLog :one
SELECT * FROM practice_log WHERE id = $1 AND deleted_at IS NULL;

-- name: ListLogsBySession :many
SELECT * FROM practice_log WHERE session_id = $1 AND deleted_at IS NULL ORDER BY performed_at;

-- name: ListLogsByTrick :many
SELECT * FROM practice_log
WHERE trick_id = $1 AND user_id = $2 AND deleted_at IS NULL
ORDER BY performed_at DESC
LIMIT $3;

-- name: UpdateLog :one
UPDATE practice_log
SET attempts = $2, sum_value = $3, max_value = $4, min_value = $5, successes = $6, performed_at = $7,
    updated_at = $8, updated_by = $9
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteLog :exec
UPDATE practice_log SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3 WHERE id = $1;
