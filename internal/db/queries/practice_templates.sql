-- name: CreatePracticeTemplate :one
INSERT INTO practice_template (id, user_id, name, description, icon, visibility, created_at, created_by, updated_at, updated_by)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $7, $8)
RETURNING *;

-- name: GetPracticeTemplate :one
SELECT * FROM practice_template WHERE id = $1 AND deleted_at IS NULL;

-- name: ListPracticeTemplatesByUser :many
SELECT * FROM practice_template WHERE user_id = $1 AND deleted_at IS NULL ORDER BY name;

-- name: UpdatePracticeTemplate :one
UPDATE practice_template
SET name = $2, description = $3, icon = $4, visibility = $5, updated_at = $6, updated_by = $7
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeletePracticeTemplate :exec
UPDATE practice_template SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3
WHERE id = $1 AND deleted_at IS NULL;

-- name: CreateTemplateItem :one
INSERT INTO practice_template_item (id, template_id, position, kind, trick_id, note, metric, stat, comparator, target, side, alarm, created_at, created_by, updated_at, updated_by, prop)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $13, $14, sqlc.narg(prop))
RETURNING *;

-- name: ListTemplateItems :many
SELECT * FROM practice_template_item
WHERE template_id = $1 AND deleted_at IS NULL
ORDER BY position;

-- name: LastTemplateItemPosition :one
SELECT position FROM practice_template_item
WHERE template_id = $1 AND deleted_at IS NULL
ORDER BY position DESC
LIMIT 1;

-- name: UpdateTemplateItem :one
UPDATE practice_template_item
SET note = $2, metric = $3, stat = $4, comparator = $5, target = $6, side = $7, alarm = $8,
    updated_at = $9, updated_by = $10, prop = sqlc.narg(prop)
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: MoveTemplateItem :one
UPDATE practice_template_item SET position = $2, updated_at = $3, updated_by = $4
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteTemplateItem :exec
UPDATE practice_template_item SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3
WHERE id = $1 AND deleted_at IS NULL;

-- name: GetTemplateItem :one
SELECT * FROM practice_template_item WHERE id = $1 AND deleted_at IS NULL;

-- name: SetPracticeTemplateConstraints :one
UPDATE practice_template
SET constraints = sqlc.narg(constraints), updated_at = sqlc.arg(updated_at), updated_by = sqlc.arg(updated_by)
WHERE id = sqlc.arg(id) AND deleted_at IS NULL
RETURNING *;
