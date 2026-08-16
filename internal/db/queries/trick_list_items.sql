-- name: AddTrickListItem :one
INSERT INTO trick_list_items (trick_list_id, trick_id, position, created_at, created_by, updated_at, updated_by)
VALUES ($1, $2, $3, $4, $5, $4, $5)
ON CONFLICT (trick_list_id, trick_id) DO UPDATE
    SET position = excluded.position, updated_at = excluded.updated_at, updated_by = excluded.updated_by,
        deleted_at = NULL, deleted_by = NULL
RETURNING *;

-- name: ListTrickListItems :many
SELECT * FROM trick_list_items
WHERE trick_list_id = $1 AND deleted_at IS NULL
ORDER BY position;

-- name: RemoveTrickListItem :exec
UPDATE trick_list_items SET deleted_at = $3, deleted_by = $4, updated_at = $3, updated_by = $4
WHERE trick_list_id = $1 AND trick_id = $2;
