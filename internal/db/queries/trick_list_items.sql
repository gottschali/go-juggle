-- name: AddTrickListItem :one
-- Puts a trick on a list. A trick removed from it before gets its old
-- item back (id, creation time, note) at the new position.
INSERT INTO trick_list_items (id, trick_list_id, kind, trick_id, note, position, created_at, created_by, updated_at, updated_by)
VALUES (sqlc.arg(id), sqlc.arg(trick_list_id), 'trick', sqlc.arg(trick_id), sqlc.narg(note), sqlc.arg(position),
        sqlc.arg(created_at), sqlc.arg(created_by), sqlc.arg(created_at), sqlc.arg(created_by))
ON CONFLICT (trick_list_id, trick_id) WHERE trick_id IS NOT NULL DO UPDATE
    SET position = excluded.position, updated_at = excluded.updated_at, updated_by = excluded.updated_by,
        note = COALESCE(excluded.note, trick_list_items.note), deleted_at = NULL, deleted_by = NULL
RETURNING *;

-- name: AddTrickListNote :one
INSERT INTO trick_list_items (id, trick_list_id, kind, note, position, created_at, created_by, updated_at, updated_by)
VALUES (sqlc.arg(id), sqlc.arg(trick_list_id), 'note', sqlc.arg(note), sqlc.arg(position),
        sqlc.arg(created_at), sqlc.arg(created_by), sqlc.arg(created_at), sqlc.arg(created_by))
RETURNING *;

-- name: GetTrickListItem :one
-- The live item of a trick on a list.
SELECT * FROM trick_list_items WHERE trick_list_id = $1 AND trick_id = $2 AND deleted_at IS NULL;

-- name: GetTrickListItemByID :one
SELECT * FROM trick_list_items WHERE trick_list_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: SetTrickListItemNote :one
UPDATE trick_list_items SET note = $3, updated_at = $4, updated_by = $5
WHERE trick_list_id = $1 AND id = $2 AND deleted_at IS NULL
RETURNING *;

-- name: ListTrickListItems :many
SELECT * FROM trick_list_items
WHERE trick_list_id = $1 AND deleted_at IS NULL
ORDER BY position;

-- name: ListOrderedTrickListItems :many
-- Includes hidden items so order edits can avoid their positions.
SELECT sqlc.embed(i), (i.kind = 'note' OR t.id IS NOT NULL)::boolean AS visible
FROM trick_list_items i
LEFT JOIN tricks t ON t.id = i.trick_id AND t.deleted_at IS NULL
WHERE i.trick_list_id = $1 AND i.deleted_at IS NULL
ORDER BY i.position;

-- name: ListTrickListEntries :many
-- A list's live trick items with their tricks, in list order. An item
-- whose trick was deleted drops out rather than showing a dangling row.
-- The notes between them are ListTrickListNotes.
SELECT i.id, i.position, i.note, i.created_at, sqlc.embed(t)
FROM trick_list_items i
JOIN tricks t ON t.id = i.trick_id
WHERE i.trick_list_id = $1 AND i.deleted_at IS NULL AND t.deleted_at IS NULL
ORDER BY i.position;

-- name: ListTrickListNotes :many
-- A list's live note items, in list order.
SELECT * FROM trick_list_items
WHERE trick_list_id = $1 AND kind = 'note' AND deleted_at IS NULL
ORDER BY position;

-- name: LastTrickListPosition :one
SELECT position FROM trick_list_items
WHERE trick_list_id = $1 AND deleted_at IS NULL
ORDER BY position DESC
LIMIT 1;

-- name: SetTrickListItemPosition :exec
UPDATE trick_list_items SET position = $3, updated_at = $4, updated_by = $5
WHERE trick_list_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: RemoveTrickListItem :execrows
-- Takes an item, a trick or a note, off a list.
UPDATE trick_list_items SET deleted_at = $3, deleted_by = $4, updated_at = $3, updated_by = $4
WHERE trick_list_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: RemoveTrickFromList :exec
-- Takes a trick off a list, whatever its item's id (Save to list's toggle).
UPDATE trick_list_items SET deleted_at = $3, deleted_by = $4, updated_at = $3, updated_by = $4
WHERE trick_list_id = $1 AND trick_id = $2 AND deleted_at IS NULL;

-- name: ListItemLastPracticed :many
-- Only the requesting viewer's live logs for tricks on this list.
SELECT i.trick_id, MAX(pl.performed_at)::timestamptz AS last_practiced_at
FROM trick_list_items i
JOIN practice_log pl ON pl.trick_id = i.trick_id
WHERE i.trick_list_id = sqlc.arg(list_id) AND i.deleted_at IS NULL
  AND pl.user_id = sqlc.arg(user_id) AND pl.deleted_at IS NULL
GROUP BY i.trick_id;
