-- name: AddTrickTag :one
INSERT INTO trick_tags (trick_id, tag_id, tagged_by, created_at)
VALUES ($1, $2, $3, $4)
ON CONFLICT (trick_id, tag_id, tagged_by) DO UPDATE
    SET created_at = EXCLUDED.created_at
RETURNING *;

-- name: ListTagsForTrick :many
-- Only the tags tagged_by applied: a trick on a public list is shared, but
-- each user's tags on it stay their own.
SELECT t.* FROM tags t
JOIN trick_tags tt ON tt.tag_id = t.id
WHERE tt.trick_id = $1 AND tt.tagged_by = $2 AND t.deleted_at IS NULL
ORDER BY t.name;

-- name: RemoveTrickTag :exec
DELETE FROM trick_tags
WHERE trick_id = $1 AND tag_id = $2 AND tagged_by = $3;

-- name: ListTagAssignments :many
-- Every live tag the user put on a live trick, as (trick, tag) pairs: one
-- query for a whole table's tags, to show and filter by.
SELECT tt.trick_id, tt.tag_id
FROM trick_tags tt
JOIN tags t ON t.id = tt.tag_id AND t.deleted_at IS NULL
JOIN tricks tr ON tr.id = tt.trick_id AND tr.deleted_at IS NULL
WHERE tt.tagged_by = $1
ORDER BY tt.trick_id, t.name;
