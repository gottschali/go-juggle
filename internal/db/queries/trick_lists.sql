-- name: CreateTrickList :one
INSERT INTO trick_lists (id, user_id, name, description, icon, visibility, created_at, created_by, updated_at, updated_by)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $7, $8)
RETURNING *;

-- name: GetTrickList :one
SELECT * FROM trick_lists WHERE id = $1 AND deleted_at IS NULL;

-- name: GetTrickListByOwnerName :one
SELECT * FROM trick_lists WHERE user_id = $1 AND name = $2 AND deleted_at IS NULL;

-- name: ListTrickListsByUser :many
SELECT * FROM trick_lists WHERE user_id = $1 AND deleted_at IS NULL ORDER BY name;

-- name: ListReadableTrickLists :many
-- The user's own lists plus everyone's public ones, own first. is_built_in
-- marks the system account's lists; other owners stay anonymous.
SELECT
    sqlc.embed(l),
    u.is_system AS is_built_in,
    (SELECT COUNT(*) FROM trick_list_items i
     JOIN tricks t ON t.id = i.trick_id
     WHERE i.trick_list_id = l.id AND i.deleted_at IS NULL AND t.deleted_at IS NULL)::bigint AS item_count
FROM trick_lists l
JOIN users u ON u.id = l.user_id
WHERE l.deleted_at IS NULL AND (l.user_id = sqlc.arg(user_id) OR l.visibility = 'public')
ORDER BY (l.user_id = sqlc.arg(user_id)) DESC, u.is_system DESC, l.name;

-- name: GetTrickListWithOwner :one
SELECT
    sqlc.embed(l),
    u.is_system AS is_built_in,
    (SELECT COUNT(*) FROM trick_list_items i
     JOIN tricks t ON t.id = i.trick_id
     WHERE i.trick_list_id = l.id AND i.deleted_at IS NULL AND t.deleted_at IS NULL)::bigint AS item_count
FROM trick_lists l
JOIN users u ON u.id = l.user_id
WHERE l.id = $1 AND l.deleted_at IS NULL;

-- name: ListTrickListsContaining :many
-- Which of a user's own lists hold a trick: backs the trick page's save
-- control.
SELECT l.id FROM trick_lists l
JOIN trick_list_items i ON i.trick_list_id = l.id
WHERE l.user_id = $1 AND i.trick_id = $2 AND l.deleted_at IS NULL AND i.deleted_at IS NULL;

-- name: UpdateTrickList :one
UPDATE trick_lists
SET name = $2, description = $3, icon = $4, visibility = $5, updated_at = $6, updated_by = $7
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteTrickList :exec
UPDATE trick_lists SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3 WHERE id = $1;
