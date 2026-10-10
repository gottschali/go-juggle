-- name: CreateProject :one
INSERT INTO project (id, user_id, name, description, created_at, created_by, updated_at, updated_by)
VALUES ($1, $2, $3, $4, $5, $6, $5, $6)
RETURNING *;

-- name: GetProject :one
SELECT * FROM project WHERE id = $1 AND deleted_at IS NULL;

-- name: ListProjectsByUser :many
SELECT * FROM project WHERE user_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC;

-- name: UpdateProject :one
UPDATE project SET name = $2, description = $3, visibility = $4, icon = $7, updated_at = $5, updated_by = $6
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteProject :exec
UPDATE project SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3 WHERE id = $1;

-- name: AddProjectGoal :exec
INSERT INTO project_goal (project_id, goal_id, created_at)
VALUES ($1, $2, $3)
ON CONFLICT (project_id, goal_id) DO NOTHING;

-- name: RemoveProjectGoal :exec
DELETE FROM project_goal WHERE project_id = $1 AND goal_id = $2;

-- name: RemoveOtherProjectGoals :exec
-- Takes every goal but keep out of a project; the goals themselves stay.
DELETE FROM project_goal WHERE project_id = $1 AND NOT (goal_id = ANY (sqlc.arg(keep)::uuid[]));

-- name: ListProjectGoalsByUser :many
-- Every (project, live goal) pair of a user's live projects, oldest
-- membership first: one query for the whole projects page. A deleted
-- goal drops out of its projects.
SELECT pg.project_id, pg.goal_id
FROM project_goal pg
JOIN project p ON p.id = pg.project_id
JOIN goal g ON g.id = pg.goal_id
WHERE p.user_id = $1 AND p.deleted_at IS NULL AND g.deleted_at IS NULL
ORDER BY pg.created_at, pg.goal_id;
