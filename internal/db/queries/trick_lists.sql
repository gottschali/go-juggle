-- name: CreateTrickList :one
INSERT INTO trick_lists (id, user_id, name, description, icon, visibility, forked_from_id, created_at, created_by, updated_at, updated_by)
VALUES ($1, $2, $3, $4, $5, $6, sqlc.narg(forked_from_id), $7, $8, $7, $8)
RETURNING *;

-- name: GetTrickList :one
SELECT * FROM trick_lists WHERE id = $1 AND deleted_at IS NULL;

-- name: LockTrickList :one
-- Serializes writes to a list's membership and order.
SELECT * FROM trick_lists WHERE id = $1 AND deleted_at IS NULL FOR NO KEY UPDATE;

-- name: GetTrickListByOwnerName :one
SELECT * FROM trick_lists WHERE user_id = $1 AND name = $2 AND deleted_at IS NULL;

-- name: ListTrickListsByUser :many
SELECT * FROM trick_lists WHERE user_id = $1 AND deleted_at IS NULL ORDER BY name;

-- name: ListLibraryTrickLists :many
-- A user's library: their own lists, the public lists they follow, and the
-- built-in ones, own first. is_built_in marks the system account's lists.
SELECT
    sqlc.embed(l),
    u.is_system AS is_built_in,
    u.username AS owner_username,
    (SELECT COUNT(*) FROM trick_list_items i
     JOIN tricks t ON t.id = i.trick_id
     WHERE i.trick_list_id = l.id AND i.deleted_at IS NULL AND t.deleted_at IS NULL)::bigint AS item_count,
    EXISTS (SELECT 1 FROM trick_list_follows f WHERE f.trick_list_id = l.id AND f.user_id = sqlc.arg(user_id))::boolean AS following,
    (SELECT COUNT(*) FROM trick_list_follows f WHERE f.trick_list_id = l.id)::bigint AS follower_count,
    (SELECT COUNT(*) FROM trick_lists c WHERE c.forked_from_id = l.id AND c.deleted_at IS NULL)::bigint AS fork_count,
    -- '' when it isn't a fork, or its source is gone or no longer readable.
    COALESCE((SELECT src.name FROM trick_lists src
     WHERE src.id = l.forked_from_id AND src.deleted_at IS NULL
       AND (src.visibility = 'public' OR src.user_id = sqlc.arg(user_id))), '')::text AS forked_from_name
FROM trick_lists l
JOIN users u ON u.id = l.user_id
WHERE l.deleted_at IS NULL
  AND (
    l.user_id = sqlc.arg(user_id)
    OR (l.visibility = 'public' AND (
        u.is_system
        OR EXISTS (SELECT 1 FROM trick_list_follows f WHERE f.trick_list_id = l.id AND f.user_id = sqlc.arg(user_id))
    ))
  )
ORDER BY (l.user_id = sqlc.arg(user_id)) DESC, u.is_system DESC, l.name;

-- name: ListPublicTrickLists :many
-- One page of other users' public lists (built-in ones are listed in every
-- library already), filtered by a name search and ordered by popularity
-- (followers plus forks) or recency. total_count is the unpaged count.
SELECT
    sqlc.embed(l),
    u.is_system AS is_built_in,
    u.username AS owner_username,
    (SELECT COUNT(*) FROM trick_list_items i
     JOIN tricks t ON t.id = i.trick_id
     WHERE i.trick_list_id = l.id AND i.deleted_at IS NULL AND t.deleted_at IS NULL)::bigint AS item_count,
    EXISTS (SELECT 1 FROM trick_list_follows f WHERE f.trick_list_id = l.id AND f.user_id = sqlc.arg(user_id))::boolean AS following,
    (SELECT COUNT(*) FROM trick_list_follows f WHERE f.trick_list_id = l.id)::bigint AS follower_count,
    (SELECT COUNT(*) FROM trick_lists c WHERE c.forked_from_id = l.id AND c.deleted_at IS NULL)::bigint AS fork_count,
    -- '' when it isn't a fork, or its source is gone or no longer readable.
    COALESCE((SELECT src.name FROM trick_lists src
     WHERE src.id = l.forked_from_id AND src.deleted_at IS NULL
       AND (src.visibility = 'public' OR src.user_id = sqlc.arg(user_id))), '')::text AS forked_from_name,
    COUNT(*) OVER ()::bigint AS total_count
FROM trick_lists l
JOIN users u ON u.id = l.user_id
WHERE l.deleted_at IS NULL
  AND l.visibility = 'public'
  AND l.user_id <> sqlc.arg(user_id)
  AND NOT u.is_system
  AND (sqlc.arg(search)::text = '' OR l.name ILIKE '%' || sqlc.arg(search)::text || '%')
ORDER BY
    CASE WHEN sqlc.arg(sort)::text = 'popular' THEN
        (SELECT COUNT(*) FROM trick_list_follows f WHERE f.trick_list_id = l.id)
        + (SELECT COUNT(*) FROM trick_lists c WHERE c.forked_from_id = l.id AND c.deleted_at IS NULL)
    END DESC NULLS LAST,
    l.created_at DESC,
    l.id
LIMIT sqlc.arg(row_limit) OFFSET sqlc.arg(row_offset);

-- name: GetTrickListWithOwner :one
SELECT
    sqlc.embed(l),
    u.is_system AS is_built_in,
    u.username AS owner_username,
    (SELECT COUNT(*) FROM trick_list_items i
     JOIN tricks t ON t.id = i.trick_id
     WHERE i.trick_list_id = l.id AND i.deleted_at IS NULL AND t.deleted_at IS NULL)::bigint AS item_count,
    EXISTS (SELECT 1 FROM trick_list_follows f WHERE f.trick_list_id = l.id AND f.user_id = sqlc.arg(user_id))::boolean AS following,
    (SELECT COUNT(*) FROM trick_list_follows f WHERE f.trick_list_id = l.id)::bigint AS follower_count,
    (SELECT COUNT(*) FROM trick_lists c WHERE c.forked_from_id = l.id AND c.deleted_at IS NULL)::bigint AS fork_count,
    -- '' when it isn't a fork, or its source is gone or no longer readable.
    COALESCE((SELECT src.name FROM trick_lists src
     WHERE src.id = l.forked_from_id AND src.deleted_at IS NULL
       AND (src.visibility = 'public' OR src.user_id = sqlc.arg(user_id))), '')::text AS forked_from_name
FROM trick_lists l
JOIN users u ON u.id = l.user_id
WHERE l.id = sqlc.arg(id) AND l.deleted_at IS NULL;

-- name: FollowTrickList :exec
INSERT INTO trick_list_follows (user_id, trick_list_id, created_at)
VALUES ($1, $2, $3)
ON CONFLICT (user_id, trick_list_id) DO NOTHING;

-- name: UnfollowTrickList :exec
DELETE FROM trick_list_follows WHERE user_id = $1 AND trick_list_id = $2;

-- name: ListTrickListsContaining :many
-- Which of a user's own lists hold a trick: backs the trick page's save
-- control.
SELECT l.id FROM trick_lists l
JOIN trick_list_items i ON i.trick_list_id = l.id
WHERE l.user_id = $1 AND i.trick_id = $2 AND l.deleted_at IS NULL AND i.deleted_at IS NULL;

-- name: UpdateTrickList :one
UPDATE trick_lists
SET name = $2, description = $3, icon = $4, visibility = $5, updated_at = $6, updated_by = $7,
    header_media_id = CASE WHEN sqlc.arg(set_header_media)::boolean THEN sqlc.narg(header_media_id)::uuid ELSE header_media_id END
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteTrickList :exec
UPDATE trick_lists SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3, header_media_id = NULL WHERE id = $1;
