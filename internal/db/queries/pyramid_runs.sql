-- name: CreatePyramidRun :one
-- A replay of a create (the id is there) returns no row; the service reads
-- the stored one.
INSERT INTO pyramid_run (id, user_id, session_id, plan_item_id, rows, strict, result, completed_at, created_at, updated_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, sqlc.narg(completed_at), $8, $8)
ON CONFLICT (id) DO NOTHING
RETURNING id, user_id, session_id, plan_item_id, rows, strict, result, completed_at, created_at, updated_at;

-- name: UpdatePyramidRun :one
-- What a run takes as it is practised: its attempts, the rows the coach
-- lowered, and its end. An end once set stays, so a late replay cannot
-- reopen a finished run.
UPDATE pyramid_run
SET rows = $2, result = $3, completed_at = COALESCE(completed_at, sqlc.narg(completed_at)), updated_at = $4
WHERE id = $1
RETURNING id, user_id, session_id, plan_item_id, rows, strict, result, completed_at, created_at, updated_at;

-- name: GetPyramidRun :one
SELECT id, user_id, session_id, plan_item_id, rows, strict, result, completed_at, created_at, updated_at
FROM pyramid_run WHERE id = $1;

-- name: ListPyramidRunsBySession :many
-- A session's runs, oldest first (the ids are UUIDv7).
SELECT id, user_id, session_id, plan_item_id, rows, strict, result, completed_at, created_at, updated_at
FROM pyramid_run WHERE session_id = $1
ORDER BY id;
