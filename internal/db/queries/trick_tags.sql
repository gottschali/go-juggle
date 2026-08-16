-- name: AddTrickTag :one
INSERT INTO trick_tags (trick_id, tag_id, tagged_by, created_at)
VALUES ($1, $2, $3, $4)
ON CONFLICT (trick_id, tag_id, tagged_by) DO UPDATE
    SET deleted_at = NULL, deleted_by = NULL
RETURNING *;

-- name: ListTagsForTrick :many
SELECT t.* FROM tags t
JOIN trick_tags tt ON tt.tag_id = t.id
WHERE tt.trick_id = $1 AND tt.deleted_at IS NULL AND t.deleted_at IS NULL
ORDER BY t.name;

-- name: RemoveTrickTag :exec
UPDATE trick_tags SET deleted_at = $4, deleted_by = $5
WHERE trick_id = $1 AND tag_id = $2 AND tagged_by = $3;
