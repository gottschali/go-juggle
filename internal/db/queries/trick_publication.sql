-- name: GetCommunityAccount :one
SELECT id FROM users WHERE is_system AND email = $1;

-- name: GetPublicationBoundary :one
SELECT published_at FROM trick_publications
WHERE publisher_id = $1 AND published_at > sqlc.arg(since)
ORDER BY published_at DESC OFFSET sqlc.arg(skip_rows)::int LIMIT 1;

-- name: RecordTrickPublication :exec
INSERT INTO trick_publications (id, publisher_id, published_at) VALUES ($1, $2, $3);

-- name: ListPublicationMatches :many
SELECT t.id, t.name, COALESCE(s.num_props, t.num_props, 0)::smallint AS num_props, t.siteswap_id
FROM tricks t LEFT JOIN siteswaps s ON s.id = t.siteswap_id
WHERE visibility = 'public' AND t.deleted_at IS NULL
  AND (
      siteswap_id = sqlc.narg(siteswap_id)::uuid OR lower(name) = lower(sqlc.narg(name)::text)
      OR (length(sqlc.narg(name)::text) >= 3 AND starts_with(lower(name), lower(sqlc.narg(name)::text)))
      OR (length(name) >= 3 AND starts_with(lower(sqlc.narg(name)::text), lower(name)))
  )
ORDER BY (siteswap_id = sqlc.narg(siteswap_id)::uuid) DESC NULLS LAST,
         (lower(name) = lower(sqlc.narg(name)::text)) DESC NULLS LAST, name NULLS LAST, t.id
LIMIT 20;

-- name: HasCommunityPattern :one
SELECT EXISTS (
    SELECT 1 FROM tricks WHERE siteswap_id = $1 AND visibility = 'public' AND deleted_at IS NULL
);

-- name: PublishTrick :one
UPDATE tricks
SET owner_id = sqlc.arg(community), created_by = sqlc.arg(community), updated_by = sqlc.arg(community),
    name = sqlc.narg(name), description = sqlc.narg(description), num_props = sqlc.narg(num_props),
    visibility = 'public', published_by = sqlc.arg(author), published_at = sqlc.arg(published_at),
    updated_at = sqlc.arg(published_at)
WHERE id = sqlc.arg(id) AND owner_id = sqlc.arg(author) AND visibility = 'private' AND deleted_at IS NULL
RETURNING *;

-- name: PublishTrickLinks :exec
UPDATE trick_links SET created_by = sqlc.arg(community), is_public = true
WHERE trick_id = sqlc.arg(trick_id) AND created_by = sqlc.arg(author)
  AND id = ANY(sqlc.arg(selected)::uuid[]);

-- name: WithdrawTrickLinks :exec
UPDATE trick_links SET created_by = sqlc.arg(author), is_public = false
WHERE trick_id = sqlc.arg(trick_id) AND is_public;

-- name: SetTrickReferenceCreator :exec
UPDATE trick_references SET created_by = sqlc.arg(creator)
WHERE from_trick_id = sqlc.arg(trick_id) AND deleted_at IS NULL;

-- name: RememberPublishedTrickUse :exec
-- Existing practice and lists that previously used a shared private trick
-- now qualify for community library membership.
INSERT INTO trick_library (user_id, trick_id, added_at)
SELECT user_id, trick_id, min(created_at)
FROM trick_library_usage
WHERE trick_id = sqlc.arg(trick_id)::uuid AND user_id <> sqlc.arg(community)::uuid
GROUP BY user_id, trick_id
ON CONFLICT (user_id, trick_id) DO NOTHING;

-- name: DropCommunityOwnershipMembership :exec
DELETE FROM trick_library WHERE user_id = $1 AND trick_id = $2;

-- name: GetPublicationCredits :many
SELECT u.id, u.username, (COALESCE(p.public, false) AND NOT u.is_guest)::boolean AS profile_public,
       COALESCE(CASE WHEN p.public AND NOT u.is_guest THEN p.picture_url END, '')::text AS picture_url
FROM users u LEFT JOIN user_profile p ON p.user_id = u.id
WHERE u.id = ANY(sqlc.arg(ids)::uuid[]);

-- name: LockLiveTrick :one
SELECT * FROM tricks WHERE id = $1 AND deleted_at IS NULL FOR NO KEY UPDATE;

-- name: HasOtherTrickLibraryMembers :one
-- Archived membership still represents past use of the community trick.
SELECT EXISTS (
    SELECT 1 FROM trick_library
    WHERE trick_id = sqlc.arg(trick_id) AND user_id <> sqlc.arg(author_id)
);

-- name: WithdrawTrickPublication :one
-- Keep the last publication time internally so a write based on stale
-- public state cannot attach someone else's data to the private trick.
UPDATE tricks
SET owner_id = sqlc.arg(author), created_by = sqlc.arg(author), updated_by = sqlc.arg(author),
    visibility = 'private', published_by = NULL, updated_at = sqlc.arg(now)
WHERE id = sqlc.arg(id) AND published_by = sqlc.arg(author)
  AND visibility = 'public' AND deleted_at IS NULL
RETURNING *;

-- name: CommunityTrickInUse :one
SELECT EXISTS (
    SELECT 1 FROM trick_library
    WHERE trick_id = sqlc.arg(trick_id)
      AND user_id <> sqlc.arg(community_id)
      AND user_id IS DISTINCT FROM sqlc.narg(publisher_id)::uuid
);
