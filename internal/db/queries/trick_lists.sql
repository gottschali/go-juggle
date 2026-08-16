-- name: CreateTrickList :one
INSERT INTO trick_lists (id, user_id, name, created_at, created_by, updated_at, updated_by)
VALUES ($1, $2, $3, $4, $5, $4, $5)
RETURNING *;

-- name: GetTrickList :one
SELECT * FROM trick_lists WHERE id = $1 AND deleted_at IS NULL;

-- name: ListTrickListsByUser :many
SELECT * FROM trick_lists WHERE user_id = $1 AND deleted_at IS NULL ORDER BY name;

-- name: SoftDeleteTrickList :exec
UPDATE trick_lists SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3 WHERE id = $1;
