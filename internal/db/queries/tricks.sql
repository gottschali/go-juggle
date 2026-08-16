-- name: CreateTrick :one
INSERT INTO tricks (id, owner_id, name, siteswap_id, created_at, created_by, updated_at, updated_by)
VALUES ($1, $2, $3, $4, $5, $6, $5, $6)
RETURNING *;

-- name: GetTrick :one
SELECT * FROM tricks WHERE id = $1 AND deleted_at IS NULL;

-- name: ListTricksByOwner :many
SELECT * FROM tricks WHERE owner_id = $1 AND deleted_at IS NULL ORDER BY name;

-- name: UpdateTrickName :one
UPDATE tricks SET name = $2, updated_at = $3, updated_by = $4
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteTrick :exec
UPDATE tricks SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3 WHERE id = $1;
