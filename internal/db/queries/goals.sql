-- name: CreateGoal :one
INSERT INTO goal (id, user_id, trick_id, metric, stat, comparator, target, description, window_sessions, deadline, created_at, created_by, updated_at, updated_by, side)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $11, $12, $13)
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

-- name: UpdateCustomGoal :one
UPDATE goal SET description = $2, deadline = $3, updated_at = $4, updated_by = $5
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: MarkGoalAchieved :one
UPDATE goal SET achieved_at = $2, updated_at = $3, updated_by = $4
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: UnmarkGoalAchieved :one
UPDATE goal SET achieved_at = NULL, updated_at = $2, updated_by = $3
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteGoal :exec
UPDATE goal SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3 WHERE id = $1;

-- name: FindEqualGoal :one
-- A live goal of the user's on a trick that asks for exactly this, so
-- setting the same goal again reuses it instead of adding a duplicate.
SELECT * FROM goal
WHERE user_id = $1 AND trick_id = $2 AND metric = $3 AND stat = $4 AND comparator = $5 AND target = $6
  AND side IS NOT DISTINCT FROM $7
  AND window_sessions IS NULL AND deadline IS NULL AND deleted_at IS NULL
ORDER BY created_at
LIMIT 1;

-- name: FindEqualCustomGoal :one
-- FindEqualGoal for a custom goal: the same text on the same trick.
SELECT * FROM goal
WHERE user_id = $1 AND trick_id = $2 AND description = $3 AND side IS NOT DISTINCT FROM $4
  AND deadline IS NULL AND deleted_at IS NULL
ORDER BY created_at
LIMIT 1;
