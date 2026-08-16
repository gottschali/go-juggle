-- name: AddTrickListItem :one
INSERT INTO trick_list_items (trick_list_id, trick_id, position, updated_at)
VALUES ($1, $2, $3, $4)
ON CONFLICT (trick_list_id, trick_id) DO UPDATE
    SET position = excluded.position, updated_at = excluded.updated_at, deleted_at = NULL
RETURNING *;

-- name: ListTrickListItems :many
SELECT * FROM trick_list_items
WHERE trick_list_id = $1 AND deleted_at IS NULL
ORDER BY position;

-- name: RemoveTrickListItem :exec
UPDATE trick_list_items SET deleted_at = $3, updated_at = $3
WHERE trick_list_id = $1 AND trick_id = $2;
