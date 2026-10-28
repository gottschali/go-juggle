-- name: CreateGoal :one
INSERT INTO goal (id, user_id, trick_id, metric, stat, comparator, target, description, window_sessions, deadline, created_at, created_by, updated_at, updated_by, side, trick_list_id)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $11, $12, $13, sqlc.narg(trick_list_id))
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
-- A list's goals, oldest first: what its items are aimed at. A goal whose
-- trick was deleted drops out, like the list item for it does.
SELECT g.* FROM goal g
JOIN tricks t ON t.id = g.trick_id
WHERE g.trick_list_id = $1 AND g.deleted_at IS NULL AND t.deleted_at IS NULL
ORDER BY g.created_at, g.id;

-- name: ListTrickListGoalsByUser :many
-- Every goal of a user's that sits on one of their lists, oldest first:
-- one query for the whole lists page.
SELECT g.* FROM goal g
JOIN tricks t ON t.id = g.trick_id
JOIN trick_lists l ON l.id = g.trick_list_id
WHERE g.user_id = $1 AND g.deleted_at IS NULL AND t.deleted_at IS NULL AND l.deleted_at IS NULL
ORDER BY g.created_at, g.id;

-- name: UpdateGoal :one
UPDATE goal SET stat = $2, comparator = $3, target = $4, window_sessions = $5, deadline = $6, updated_at = $7, updated_by = $8, milestone = $9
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
