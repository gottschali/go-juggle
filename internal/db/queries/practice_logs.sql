-- name: CreateLog :one
INSERT INTO practice_log (
    id, user_id, session_id, trick_id, metric, grain, attempts,
    sum_value, max_value, min_value, performed_at,
    created_at, created_by, updated_at, updated_by, side, duration_seconds
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $12, $13, $14, $15)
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

-- name: ListLogsByUser :many
-- A page of a user's logs, newest first, from just before a time: the
-- profile's table of every log.
SELECT * FROM practice_log
WHERE user_id = $1 AND deleted_at IS NULL AND performed_at < $2
ORDER BY performed_at DESC, id DESC
LIMIT $3;

-- name: UpdateLog :one
UPDATE practice_log
SET attempts = $2, sum_value = $3, max_value = $4, min_value = $5, performed_at = $6,
    updated_at = $7, updated_by = $8, duration_seconds = $9
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteLog :exec
UPDATE practice_log SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3 WHERE id = $1;

-- name: ListLogsForExport :many
-- Every live log of a user with its trick and session, oldest first: the
-- rows of the practice CSV export.
SELECT
    pl.id, pl.performed_at, pl.metric, pl.grain, pl.attempts,
    pl.sum_value, pl.max_value, pl.min_value, pl.side, pl.duration_seconds,
    t.name AS trick_name, s.notation AS siteswap,
    pl.session_id, ps.started_at AS session_started_at, ps.location AS session_location
FROM practice_log pl
JOIN tricks t ON t.id = pl.trick_id
LEFT JOIN siteswaps s ON s.id = t.siteswap_id
LEFT JOIN practice_session ps ON ps.id = pl.session_id
WHERE pl.user_id = $1 AND pl.deleted_at IS NULL
ORDER BY pl.performed_at, pl.id;

-- name: SessionHasLogs :one
SELECT EXISTS (
    SELECT 1 FROM practice_log WHERE session_id = $1 AND deleted_at IS NULL
)::boolean AS has_logs;
