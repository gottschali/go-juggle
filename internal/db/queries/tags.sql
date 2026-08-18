-- name: CreateTag :one
INSERT INTO tags (id, owner_id, name, is_fixed, created_at, created_by, updated_at, updated_by)
VALUES ($1, $2, $3, $4, $5, $6, $5, $6)
RETURNING *;

-- name: ListTagsForOwner :many
-- A user's own tags plus every fixed (system, owner_id NULL) tag.
SELECT * FROM tags WHERE (owner_id = $1 OR owner_id IS NULL) AND deleted_at IS NULL ORDER BY name;

-- name: GetTag :one
SELECT * FROM tags WHERE id = $1 AND deleted_at IS NULL;

-- name: UpdateTagName :one
UPDATE tags SET name = $2, updated_at = $3, updated_by = $4
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteTag :exec
UPDATE tags SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3 WHERE id = $1;
