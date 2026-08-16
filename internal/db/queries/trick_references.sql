-- name: CreateTrickReference :one
INSERT INTO trick_references (id, from_trick_id, to_trick_id, kind, created_at, created_by)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING *;

-- name: ListReferencesForTrick :many
SELECT * FROM trick_references
WHERE from_trick_id = $1 AND deleted_at IS NULL
ORDER BY kind, to_trick_id;
