-- name: CreateGoal :one
INSERT INTO goal (id, user_id, trick_id, metric, stat, target, description, window_sessions, deadline, created_at, created_by, updated_at, updated_by, side, trick_list_id, prop)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $10, $11, $12, sqlc.narg(trick_list_id), sqlc.narg(prop))
RETURNING *;

-- name: GetGoal :one
SELECT * FROM goal WHERE id = $1 AND deleted_at IS NULL;

-- name: ListGoalsByUser :many
SELECT * FROM goal WHERE user_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC;

-- name: ListMilestonesByUser :many
-- A user's live milestones, achieved or not: the service reads which are
-- still open, since a stat goal's logs can meet it without a tick.
SELECT * FROM goal WHERE user_id = $1 AND milestone AND deleted_at IS NULL;

-- name: ListGoalsByTrick :many
SELECT * FROM goal WHERE trick_id = $1 AND user_id = $2 AND deleted_at IS NULL ORDER BY created_at DESC;

-- name: ListGoalsByTrickList :many
-- Goals the viewer sees on a list, oldest first: all of them for its owner,
-- and on a link-shared list for anyone; a public list keeps them to its owner.
SELECT g.* FROM goal g
JOIN tricks t ON t.id = g.trick_id
JOIN trick_lists l ON l.id = g.trick_list_id
WHERE l.id = sqlc.arg(list_id) AND l.deleted_at IS NULL
  AND (l.visibility = 'shared' OR l.user_id = sqlc.arg(viewer_id))
  AND g.deleted_at IS NULL AND t.deleted_at IS NULL
ORDER BY g.created_at, g.id;

-- name: ListTrickListGoalsByUser :many
-- Goals on a user's lists, oldest first.
SELECT g.* FROM goal g
JOIN tricks t ON t.id = g.trick_id
JOIN trick_lists l ON l.id = g.trick_list_id
WHERE g.user_id = $1 AND g.deleted_at IS NULL AND t.deleted_at IS NULL AND l.deleted_at IS NULL
ORDER BY g.created_at, g.id;

-- name: UpdateGoal :one
UPDATE goal SET stat = $2, target = $3, window_sessions = $4, deadline = $5, updated_at = $6, updated_by = $7, milestone = $8,
    prop = sqlc.narg(prop)
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: UpdateCustomGoal :one
UPDATE goal SET description = $2, deadline = $3, updated_at = $4, updated_by = $5, milestone = $6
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
WHERE user_id = $1 AND trick_id = $2 AND metric = $3 AND stat = $4 AND target = $5
  AND side IS NOT DISTINCT FROM $6 AND prop IS NOT DISTINCT FROM sqlc.narg(prop)
  AND window_sessions IS NULL AND deadline IS NULL AND deleted_at IS NULL
ORDER BY created_at
LIMIT 1;

-- name: FindEqualCustomGoal :one
-- FindEqualGoal for a custom goal: the same text on the same trick.
SELECT * FROM goal
WHERE user_id = $1 AND trick_id = $2 AND description = $3 AND side IS NOT DISTINCT FROM $4
  AND prop IS NOT DISTINCT FROM sqlc.narg(prop)
  AND deadline IS NULL AND deleted_at IS NULL
ORDER BY created_at
LIMIT 1;

-- name: SetGoalTrickList :one
-- Moves a goal onto a list, or off every list with a NULL.
UPDATE goal SET trick_list_id = sqlc.narg(trick_list_id), updated_at = $2, updated_by = $3
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: ClearTrickListGoals :exec
-- Takes every goal but keep off a list; the goals themselves stay on
-- their tricks.
UPDATE goal SET trick_list_id = NULL, updated_at = $2, updated_by = $3
WHERE trick_list_id = $1 AND deleted_at IS NULL AND NOT (id = ANY (sqlc.arg(keep)::uuid[]));

-- name: SoftDeleteGoalsOfTrick :exec
-- Every live goal on a trick, whoever set it: a deleted trick's goals
-- can never be met and have no page left to manage them on.
UPDATE goal SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3
WHERE trick_id = $1 AND deleted_at IS NULL;
