-- name: CreateLog :one
-- A replay of a create (the id is there) returns no row; the service reads
-- the stored one.
INSERT INTO practice_log (
    id, user_id, session_id, trick_id, metric, grain, attempts,
    sum_value, max_value, min_value, performed_at,
    created_at, created_by, updated_at, updated_by, side, duration_seconds, prop,
    pyramid_run_id, pyramid_row, best_unconfirmed
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $12, $13, $14, $15, sqlc.narg(prop),
    sqlc.narg(pyramid_run_id), sqlc.narg(pyramid_row), sqlc.arg(best_unconfirmed))
ON CONFLICT (id) DO NOTHING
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
-- A page of a user's logs, newest first, from just before a cursor: the
-- profile's table of every log. The cursor is the (performed_at, id) of
-- the last log on the previous page, since logs can share a time; the nil
-- UUID as before_id takes every log before the time. row_offset skips
-- ahead of there, for a pager that jumps to a page.
SELECT * FROM practice_log
WHERE user_id = sqlc.arg(user_id) AND deleted_at IS NULL
  AND (performed_at, id) < (sqlc.arg(before)::timestamptz, sqlc.arg(before_id)::uuid)
ORDER BY performed_at DESC, id DESC
LIMIT sqlc.arg(row_limit) OFFSET sqlc.arg(row_offset);

-- name: UpdateLog :one
-- Values saved by hand need no confirming.
UPDATE practice_log
SET attempts = $2, sum_value = $3, max_value = $4, min_value = $5, performed_at = $6,
    updated_at = $7, updated_by = $8, duration_seconds = $9, prop = sqlc.narg(prop),
    best_unconfirmed = false
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteLog :exec
UPDATE practice_log SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3 WHERE id = $1;

-- name: ListLogsForExport :many
-- Every live log of a user with its trick and session, oldest first: the
-- rows of the practice CSV export.
SELECT
    pl.id, pl.performed_at, pl.metric, pl.grain, pl.attempts,
    pl.sum_value, pl.max_value, pl.min_value, pl.side, pl.duration_seconds, pl.prop,
    t.name AS trick_name, s.notation AS siteswap,
    pl.session_id, ps.started_at AS session_started_at, ps.location AS session_location
FROM practice_log pl
JOIN tricks t ON t.id = pl.trick_id
LEFT JOIN siteswaps s ON s.id = t.siteswap_id
LEFT JOIN practice_session ps ON ps.id = pl.session_id
WHERE pl.user_id = $1 AND pl.deleted_at IS NULL
ORDER BY pl.performed_at, pl.id;

-- name: SessionHasLogs :one
-- Recorded runs that wait for a trick are practice too.
SELECT (EXISTS (
    SELECT 1 FROM practice_log l WHERE l.session_id = $1 AND l.deleted_at IS NULL
) OR EXISTS (
    SELECT 1 FROM recorded_run r WHERE r.session_id = $1 AND r.settled_at IS NULL
))::boolean AS has_logs;

-- name: ListSessionlessLogsByUser :many
-- A user's logs that belong to no session, performed in [after, before),
-- oldest first: the ones a session started late can take in.
SELECT * FROM practice_log
WHERE user_id = sqlc.arg(user_id) AND session_id IS NULL AND deleted_at IS NULL
  AND performed_at >= sqlc.arg(after) AND performed_at < sqlc.arg(before)
ORDER BY performed_at, id
LIMIT sqlc.arg(row_limit);

-- name: AttachLogsToSession :many
-- Moves sessionless logs into a session, in one statement so either all
-- of them go or none do (practice_log_guard can refuse one). Logs that
-- are someone else's, deleted, or already in a session are left alone.
UPDATE practice_log
SET session_id = sqlc.arg(session_id), updated_at = sqlc.arg(updated_at), updated_by = sqlc.arg(user_id)
WHERE id = ANY(sqlc.arg(ids)::uuid[]) AND user_id = sqlc.arg(user_id)
  AND session_id IS NULL AND deleted_at IS NULL
RETURNING *;
