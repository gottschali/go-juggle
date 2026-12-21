-- name: CreateTrickLink :one
INSERT INTO trick_links (id, trick_id, kind, url, label, created_at, created_by, start_seconds)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
RETURNING *;

-- name: GetTrickLink :one
SELECT * FROM trick_links WHERE id = $1;

-- name: ListTrickLinks :many
SELECT * FROM trick_links WHERE trick_id = $1 ORDER BY kind, created_at, id;

-- name: DeleteTrickLink :exec
DELETE FROM trick_links WHERE id = $1;

-- name: SetTrickLinkStart :one
UPDATE trick_links SET start_seconds = $3
WHERE trick_id = $1 AND id = $2 AND kind = 'media'
RETURNING *;
