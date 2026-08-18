-- name: CreateGoal :one
INSERT INTO goal (id, user_id, trick_id, metric, stat, comparator, target, window_sessions, deadline, created_at, created_by, updated_at, updated_by)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $10, $11)
RETURNING *;

-- name: GetGoal :one
SELECT * FROM goal WHERE id = $1 AND deleted_at IS NULL;

-- name: ListGoalsByUser :many
SELECT * FROM goal WHERE user_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC;

-- name: ListGoalsByTrick :many
SELECT * FROM goal WHERE trick_id = $1 AND user_id = $2 AND deleted_at IS NULL ORDER BY created_at DESC;

-- name: UpdateGoal :one
UPDATE goal SET stat = $2, comparator = $3, target = $4, window_sessions = $5, deadline = $6, updated_at = $7, updated_by = $8
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: MarkGoalAchieved :one
UPDATE goal SET achieved_at = $2, updated_at = $2, updated_by = $3
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteGoal :exec
UPDATE goal SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3 WHERE id = $1;
