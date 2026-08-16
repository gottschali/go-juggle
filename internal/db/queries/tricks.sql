-- name: CreateTrick :one
INSERT INTO tricks (id, owner_id, name, created_at, updated_at)
VALUES ($1, $2, $3, $4, $4)
RETURNING *;

-- name: GetTrick :one
SELECT * FROM tricks WHERE id = $1 AND deleted_at IS NULL;

-- name: ListTricksByOwner :many
SELECT * FROM tricks WHERE owner_id = $1 AND deleted_at IS NULL ORDER BY name;

-- name: SoftDeleteTrick :exec
UPDATE tricks SET deleted_at = $2, updated_at = $2 WHERE id = $1;
