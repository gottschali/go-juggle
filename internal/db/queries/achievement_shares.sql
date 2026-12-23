-- name: LogsThroughAchievement :many
SELECT l.*
FROM practice_log l
JOIN practice_log source ON (source.trick_id, source.user_id) = (l.trick_id, l.user_id)
WHERE source.id = $1 AND source.deleted_at IS NULL AND l.deleted_at IS NULL
  AND (l.performed_at, l.id) <= (source.performed_at, source.id)
ORDER BY l.performed_at, l.id;

-- name: CreateAchievementShare :one
INSERT INTO achievement_share (token, user_id, trick_id, content, goal_id)
VALUES ($1, $2, $3, $4, sqlc.narg(goal_id))
RETURNING *;

-- name: GetAchievementShare :one
SELECT * FROM achievement_share WHERE token = $1;

-- name: RevokeAchievementShare :execrows
DELETE FROM achievement_share WHERE token = $1 AND user_id = $2;

-- name: PreviousAchievementRecords :many
-- The bests before a log, among the logs that count as the same prop: a
-- clubs run is no record over balls (doc/adr/0014).
SELECT r.metric, MAX(r.max_value)::numeric AS best
FROM practice_reading r
JOIN practice_log reading ON reading.id = r.id
JOIN practice_log source ON source.id = $1
    AND (source.user_id, source.trick_id) = (r.user_id, r.trick_id)
JOIN tricks t ON t.id = source.trick_id
WHERE r.deleted_at IS NULL
    AND r.prop IS NOT DISTINCT FROM COALESCE(source.prop, t.prop)
    AND (reading.created_at, reading.id) < (source.created_at, source.id)
    AND r.max_value IS NOT NULL
GROUP BY r.metric;

-- name: LogsThroughMarkedGoal :many
SELECT l.*
FROM practice_log l
JOIN goal g ON (g.trick_id, g.user_id) = (l.trick_id, l.user_id)
WHERE g.id = $1 AND l.deleted_at IS NULL AND l.performed_at <= g.achieved_at
ORDER BY l.performed_at, l.id;
