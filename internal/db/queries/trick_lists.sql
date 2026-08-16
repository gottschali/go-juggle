-- name: CreateTrickList :one
INSERT INTO trick_lists (id, user_id, name, created_at, updated_at)
VALUES ($1, $2, $3, $4, $4)
RETURNING *;

-- name: GetTrickList :one
SELECT * FROM trick_lists WHERE id = $1 AND deleted_at IS NULL;

-- name: ListTrickListsByUser :many
SELECT * FROM trick_lists WHERE user_id = $1 AND deleted_at IS NULL ORDER BY name;

-- name: SoftDeleteTrickList :exec
UPDATE trick_lists SET deleted_at = $2, updated_at = $2 WHERE id = $1;
