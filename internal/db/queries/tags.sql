-- name: CreateTag :one
INSERT INTO tags (id, owner_id, name, color, is_fixed, created_at, created_by, updated_at, updated_by)
VALUES ($1, $2, $3, $4, $5, $6, $7, $6, $7)
RETURNING *;

-- name: ListTagsForOwner :many
-- A user's own tags plus every fixed (system, owner_id NULL) tag.
SELECT * FROM tags WHERE (owner_id = $1 OR owner_id IS NULL) AND deleted_at IS NULL ORDER BY name;

-- name: GetTag :one
SELECT * FROM tags WHERE id = $1 AND deleted_at IS NULL;

-- name: UpdateTag :one
-- Renames a tag and sets its color. Both are given in full: a NULL name
-- keeps the current one, and a NULL color clears it back to the derived
-- one, so the caller says which of the two it means.
UPDATE tags
SET name = COALESCE(sqlc.narg(name), name),
    color = sqlc.narg(color),
    updated_at = sqlc.arg(updated_at),
    updated_by = sqlc.arg(updated_by)
WHERE id = sqlc.arg(id) AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteTag :exec
UPDATE tags SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3 WHERE id = $1;
