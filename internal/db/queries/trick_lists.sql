-- name: CreateTrickList :one
INSERT INTO trick_lists (id, user_id, name, description, icon, visibility, forked_from_id, prop, created_at, created_by, updated_at, updated_by)
VALUES ($1, $2, $3, $4, $5, $6, sqlc.narg(forked_from_id), sqlc.narg(prop), $7, $8, $7, $8)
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
    -- The owner's profile icon and the way to their profile, when it is public.
    (COALESCE(p.public, false) AND NOT u.is_guest)::boolean AS owner_profile_public,
    (CASE WHEN p.public AND NOT u.is_guest THEN p.picture_url ELSE '' END)::text AS owner_picture_url,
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
LEFT JOIN user_profile p ON p.user_id = u.id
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
-- One page of the public lists, built-in ones included, other than the
-- user's own, filtered by a name search and ordered by popularity
-- (followers plus forks, built-in lists first) or recency. total_count is
-- the unpaged count. With an owner (a username), only that user's public
-- lists, the user's own included: what their profile shows.
SELECT
    sqlc.embed(l),
    u.is_system AS is_built_in,
    u.username AS owner_username,
    -- The owner's profile icon and the way to their profile, when it is public.
    (COALESCE(p.public, false) AND NOT u.is_guest)::boolean AS owner_profile_public,
    (CASE WHEN p.public AND NOT u.is_guest THEN p.picture_url ELSE '' END)::text AS owner_picture_url,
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
LEFT JOIN user_profile p ON p.user_id = u.id
WHERE l.deleted_at IS NULL
  AND l.visibility = 'public'
  -- IS DISTINCT FROM, not <>: signed out, user_id is NULL and <> would drop every row.
  AND (sqlc.arg(owner)::text <> '' OR l.user_id IS DISTINCT FROM sqlc.arg(user_id))
  AND (sqlc.arg(owner)::text = '' OR u.username = sqlc.arg(owner)::text)
  AND (sqlc.arg(search)::text = '' OR l.name ILIKE '%' || sqlc.arg(search)::text || '%')
ORDER BY
    CASE WHEN sqlc.arg(sort)::text = 'popular' THEN u.is_system END DESC NULLS LAST,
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
    -- The owner's profile icon and the way to their profile, when it is public.
    (COALESCE(p.public, false) AND NOT u.is_guest)::boolean AS owner_profile_public,
    (CASE WHEN p.public AND NOT u.is_guest THEN p.picture_url ELSE '' END)::text AS owner_picture_url,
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
LEFT JOIN user_profile p ON p.user_id = u.id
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
SET name = $2, description = $3, icon = $4, visibility = $5, updated_at = $6, updated_by = $7, prop = sqlc.narg(prop),
    header_media_id = CASE WHEN sqlc.arg(set_header_media)::boolean THEN sqlc.narg(header_media_id)::uuid ELSE header_media_id END
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteTrickList :exec
UPDATE trick_lists SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3, header_media_id = NULL WHERE id = $1;

-- name: SetBuiltinListText :exec
-- Brings a built-in list's description, icon and prop in line with its data.
UPDATE trick_lists SET description = sqlc.narg(description), icon = sqlc.narg(icon), prop = sqlc.narg(prop) WHERE id = $1;
