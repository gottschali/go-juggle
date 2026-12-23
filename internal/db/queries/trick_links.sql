-- name: CreateTrickLink :one
INSERT INTO trick_links (id, trick_id, kind, url, label, created_at, created_by, start_seconds, is_public)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
RETURNING *;

-- name: GetTrickLink :one
SELECT * FROM trick_links WHERE id = $1;

-- name: ListTrickLinks :many
SELECT * FROM trick_links WHERE trick_id = $1 ORDER BY kind, created_at, id;

-- name: ListVisibleTrickLinks :many
-- A merge can leave both a public and personal copy. Show the viewer's
-- own label and cue once, including when copying the visible links.
SELECT l.* FROM trick_links l
WHERE l.trick_id = $1 AND (l.created_by = $2 OR (l.is_public AND NOT EXISTS (
    SELECT FROM trick_links mine
    WHERE mine.trick_id = l.trick_id AND mine.created_by = $2 AND NOT mine.is_public
      AND mine.kind = l.kind AND mine.url = l.url
)))
ORDER BY l.kind, l.created_at, l.id;

-- name: DeleteTrickLink :exec
DELETE FROM trick_links WHERE id = $1;

-- name: SetTrickLinkStart :one
UPDATE trick_links SET start_seconds = $3
WHERE trick_id = $1 AND id = $2 AND kind = 'media'
RETURNING *;
