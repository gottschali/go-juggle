-- name: ListTrickListEdges :many
-- A list's edges between live items.
SELECT e.trick_list_id, e.from_item_id, e.to_item_id, e.created_at
FROM trick_list_edges e
JOIN trick_list_items f ON f.id = e.from_item_id AND f.deleted_at IS NULL
JOIN trick_list_items t ON t.id = e.to_item_id AND t.deleted_at IS NULL
WHERE e.trick_list_id = $1
ORDER BY e.created_at, e.from_item_id, e.to_item_id;

-- name: AddTrickListEdge :exec
INSERT INTO trick_list_edges (trick_list_id, from_item_id, to_item_id, created_at, created_by)
VALUES ($1, $2, $3, $4, $5)
ON CONFLICT (from_item_id, to_item_id) DO NOTHING;

-- name: RemoveTrickListEdge :execrows
DELETE FROM trick_list_edges
WHERE trick_list_id = $1 AND from_item_id = $2 AND to_item_id = $3;

-- name: RemoveTrickListEdgesOfItem :exec
-- Drops every edge into or out of an item that left the list.
DELETE FROM trick_list_edges
WHERE trick_list_id = $1 AND (from_item_id = $2 OR to_item_id = $2);

-- name: CountTrickListEdges :one
SELECT count(*) FROM trick_list_edges WHERE trick_list_id = $1;

-- name: SetTrickListMode :one
UPDATE trick_lists SET mode = $2, updated_at = $3, updated_by = $4
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: ListPrerequisiteSuggestions :many
-- Prerequisite references between two tricks of a list: the trick pages'
-- own opinion of what comes before what, offered to the owner as edges
-- (never added on their own). The prerequisite is the referenced trick.
SELECT pre.id AS from_item_id, nxt.id AS to_item_id
FROM trick_references r
JOIN trick_list_items pre ON pre.trick_id = r.to_trick_id
    AND pre.trick_list_id = sqlc.arg(list_id) AND pre.deleted_at IS NULL
JOIN trick_list_items nxt ON nxt.trick_id = r.from_trick_id
    AND nxt.trick_list_id = sqlc.arg(list_id) AND nxt.deleted_at IS NULL
WHERE r.kind = 'prerequisite' AND r.deleted_at IS NULL
ORDER BY pre.position, nxt.position;

-- name: TickListItem :exec
INSERT INTO trick_list_item_ticks (user_id, item_id, ticked_at)
VALUES ($1, $2, $3)
ON CONFLICT (user_id, item_id) DO NOTHING;

-- name: UntickListItem :exec
DELETE FROM trick_list_item_ticks WHERE user_id = $1 AND item_id = $2;

-- name: ListTickedItems :many
-- The items of a list the user ticked "I can do this".
SELECT k.item_id
FROM trick_list_item_ticks k
JOIN trick_list_items i ON i.id = k.item_id
WHERE k.user_id = $1 AND i.trick_list_id = $2 AND i.deleted_at IS NULL;
