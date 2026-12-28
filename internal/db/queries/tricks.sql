-- name: CreateTrick :one
INSERT INTO tricks (
    id, owner_id, name, siteswap_id, description, difficulty, num_props,
    created_at, created_by, updated_at, updated_by, animation, prop
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $8, $9, sqlc.narg(animation), sqlc.narg(prop))
RETURNING *;

-- name: GetTrick :one
SELECT * FROM tricks WHERE id = $1 AND deleted_at IS NULL;

-- name: LockOwnedTrick :one
SELECT * FROM tricks
WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL
FOR NO KEY UPDATE;

-- name: GetTrickByOwnerName :one
SELECT * FROM tricks WHERE owner_id = $1 AND name = $2 AND deleted_at IS NULL AND visibility = 'private';

-- name: IsTrickReadable :one
-- A user can read their own tricks, public tricks, and tricks on their
-- own or public lists. Ownership and per-user data are checked separately.
SELECT EXISTS (
    SELECT 1 FROM tricks t
    WHERE t.id = sqlc.arg(trick_id) AND t.deleted_at IS NULL
      AND (
        t.owner_id = sqlc.arg(user_id)
        OR t.visibility = 'public'
        OR EXISTS (
            SELECT 1 FROM trick_list_items i
            JOIN trick_lists l ON l.id = i.trick_list_id
            WHERE i.trick_id = t.id AND i.deleted_at IS NULL AND l.deleted_at IS NULL
              AND (l.visibility = 'public' OR l.user_id = sqlc.arg(user_id))
        )
      )
)::boolean AS readable;

-- name: ListReadableTricksByIDs :many
SELECT t.* FROM tricks t
WHERE t.id = ANY(sqlc.arg(ids)::uuid[]) AND t.deleted_at IS NULL
  AND (
    t.owner_id = sqlc.arg(user_id)
    OR t.visibility = 'public'
    OR EXISTS (
        SELECT 1 FROM trick_list_items i
        JOIN trick_lists l ON l.id = i.trick_list_id
        WHERE i.trick_id = t.id AND i.deleted_at IS NULL AND l.deleted_at IS NULL
          AND (l.visibility = 'public' OR l.user_id = sqlc.arg(user_id))
    )
  );

-- name: GetTrickOnReadableList :one
-- The viewer supplied this list's ID. Only live entries on that exact
-- list grant access, and a private list still requires ownership.
SELECT t.* FROM tricks t
WHERE t.id = sqlc.arg(trick_id) AND t.deleted_at IS NULL AND EXISTS (
    SELECT 1 FROM trick_list_items i
    JOIN trick_lists l ON l.id = i.trick_list_id
    WHERE i.trick_id = t.id AND i.trick_list_id = sqlc.arg(list_id)
      AND i.deleted_at IS NULL AND l.deleted_at IS NULL
      AND (l.visibility <> 'private' OR l.user_id = sqlc.arg(viewer_id))
);

-- name: ListTricksByOwner :many
SELECT * FROM tricks WHERE owner_id = $1 AND deleted_at IS NULL ORDER BY name;

-- name: ListLibraryTricks :many
SELECT sqlc.embed(t) FROM trick_library l
JOIN tricks t ON t.id = l.trick_id
WHERE l.user_id = sqlc.arg(user_id) AND t.deleted_at IS NULL
  AND (l.archived_at IS NOT NULL) = sqlc.arg(archived)::boolean
  AND (t.owner_id = l.user_id OR t.visibility = 'public')
ORDER BY t.name, t.id;

-- name: ListReadableTricks :many
-- Pickers offer library members and tricks from readable lists. The graph
-- can include the catalog as well.
SELECT * FROM tricks t
WHERE t.deleted_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM trick_library l
    WHERE l.user_id = sqlc.arg(user_id) AND l.trick_id = t.id AND l.archived_at IS NOT NULL
  )
  AND (
    t.owner_id = sqlc.arg(user_id)
    OR (t.visibility = 'public' AND (sqlc.arg(include_catalog)::boolean OR EXISTS (
        SELECT 1 FROM trick_library m
        WHERE m.user_id = sqlc.arg(user_id) AND m.trick_id = t.id
    )))
    OR (t.visibility <> 'public' AND EXISTS (
        SELECT 1 FROM trick_list_items i
        JOIN trick_lists l ON l.id = i.trick_list_id
        WHERE i.trick_id = t.id AND i.deleted_at IS NULL AND l.deleted_at IS NULL
          AND (l.visibility = 'public' OR l.user_id = sqlc.arg(user_id))
    ))
  )
ORDER BY t.name, t.id;

-- name: UpdateTrickName :one
UPDATE tricks SET name = $2, updated_at = $3, updated_by = $4
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: UpdateTrick :one
UPDATE tricks
SET name = $2, siteswap_id = $3, description = $4, difficulty = $5, num_props = $6,
    updated_at = $7, updated_by = $8, prop = sqlc.narg(prop)
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SetTrickAnimation :one
-- Sets how a trick is animated; NULL goes back to the defaults.
UPDATE tricks SET animation = sqlc.narg(animation), updated_at = $2, updated_by = $3
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SetBuiltinTrickAnimation :exec
-- Brings a built-in trick's animation in line with its data.
UPDATE tricks SET animation = sqlc.narg(animation) WHERE id = $1;

-- name: TrickProps :many
-- The props tricks' logs count as when they don't say, deleted or not.
SELECT id, prop FROM tricks WHERE id = ANY (sqlc.arg(ids)::uuid[]);

-- name: SetBuiltinTrickProp :exec
-- Brings a built-in trick's prop in line with its data.
UPDATE tricks SET prop = sqlc.narg(prop) WHERE id = $1;

-- name: NameBuiltinTrick :exec
-- Names a built-in trick that had none. A user's publication is theirs to name.
UPDATE tricks SET name = sqlc.arg(name) WHERE id = $1 AND name IS NULL AND published_at IS NULL;

-- name: SetBuiltinTrickDescription :exec
-- Brings a built-in trick's description in line with its data.
UPDATE tricks SET description = sqlc.narg(description) WHERE id = $1;

-- name: SoftDeleteTrick :exec
UPDATE tricks SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3 WHERE id = $1;

-- name: ListOwnedSiteswapTricks :many
-- The owner's live tricks that have a siteswap, with its notation, in
-- GetOwnedTrickForSiteswap's order of preference: finding the tricks that
-- share a pattern (rotations included) needs every notation at hand.
SELECT t.id, s.notation
FROM tricks t
JOIN siteswaps s ON s.id = t.siteswap_id
WHERE t.owner_id = $1 AND t.deleted_at IS NULL
ORDER BY (t.name IS NULL) DESC, t.created_at;

-- name: ListPublicTricksForPatterns :many
-- The catalog uses canonical siteswap rows. Fetch only the patterns in
-- the paste so preview cost does not grow with the whole catalog.
SELECT s.notation, sqlc.embed(t)
FROM siteswaps s
JOIN tricks t ON t.siteswap_id = s.id
WHERE s.notation = ANY(sqlc.arg(patterns)::text[])
  AND t.visibility = 'public' AND t.deleted_at IS NULL;

-- name: GetOwnedTrickForSiteswap :one
-- The owner's trick for a siteswap, preferring the siteswap-only one (the
-- one saving a bare pattern creates) over a named trick that happens to
-- use the same pattern. Backs saving patterns to lists without
-- duplicating a trick the user already has.
SELECT * FROM tricks
WHERE owner_id = $1 AND siteswap_id = $2 AND deleted_at IS NULL
ORDER BY (name IS NULL) DESC, created_at
LIMIT 1;

-- name: ListTricksByIDs :many
SELECT * FROM tricks WHERE id = ANY(sqlc.arg(ids)::uuid[]);

-- name: ListLiveNamelessTricksForSiteswap :many
-- The siteswap-only tricks on a siteswap row, at most one per owner.
SELECT id, owner_id FROM tricks
WHERE siteswap_id = $1 AND name IS NULL AND deleted_at IS NULL;

-- name: MoveTricksToSiteswap :exec
-- Repoints every trick on one siteswap row, deleted ones too, at another.
UPDATE tricks SET siteswap_id = sqlc.arg(to_id) WHERE siteswap_id = sqlc.arg(from_id);

-- name: SetTrickSiteswap :exec
-- Brings a built-in trick's siteswap in line with its data.
UPDATE tricks SET siteswap_id = $2 WHERE id = $1;

-- name: GetBuiltinTrickForSeed :one
-- User publications have a publication time even if the author deletes their account.
SELECT t.* FROM tricks t
LEFT JOIN trick_links source ON source.trick_id = t.id AND source.kind = 'source' AND (source.is_public OR source.created_by = sqlc.arg(owner_id)::uuid)
    AND source.url = sqlc.arg(source_url)::text
WHERE t.deleted_at IS NULL AND t.published_at IS NULL
  AND (NOT sqlc.arg(require_name)::boolean OR t.name = sqlc.arg(name)::text)
  AND (
    (t.owner_id = sqlc.arg(owner_id)::uuid AND (t.name = sqlc.arg(name)::text OR source.id IS NOT NULL))
    OR (t.owner_id = sqlc.arg(community)::uuid AND t.visibility = 'public' AND source.id IS NOT NULL)
  )
ORDER BY (source.id IS NOT NULL) DESC, t.visibility DESC, t.id
LIMIT 1;

-- name: GetCommunityTrickBySource :one
SELECT t.* FROM tricks t
JOIN trick_links source ON source.trick_id = t.id AND source.kind = 'source' AND source.is_public
WHERE t.deleted_at IS NULL AND t.owner_id = sqlc.arg(community)::uuid AND source.url = sqlc.arg(source_url)::text
ORDER BY t.id
LIMIT 1;

-- name: ListTricksHoldingName :many
-- The tricks that keep a built-in one from being called so: the catalog's of
-- that prop count, and the community account's private one of any count.
SELECT * FROM tricks
WHERE deleted_at IS NULL AND (
    (visibility = 'public' AND lower(name) = lower(sqlc.arg(name)::text)
        AND COALESCE(num_props, 0) = sqlc.arg(num_props)::smallint)
    OR (visibility = 'private' AND owner_id = sqlc.arg(community)::uuid AND name = sqlc.arg(name)::text)
)
ORDER BY visibility DESC, id;

-- name: PromoteBuiltinCommunityTrick :execrows
UPDATE tricks t
SET owner_id = sqlc.arg(community)::uuid, visibility = 'public',
    description = COALESCE(t.description, NULLIF(sqlc.arg(description)::text, ''))
WHERE t.id = sqlc.arg(id)::uuid AND t.deleted_at IS NULL AND t.published_at IS NULL
  AND (t.visibility = 'private' OR t.owner_id <> sqlc.arg(community)::uuid)
  AND NOT EXISTS (
    SELECT 1 FROM tricks c
    WHERE c.id <> t.id AND c.visibility = 'public' AND c.deleted_at IS NULL
      AND (
        (t.name IS NULL AND c.name IS NULL AND c.siteswap_id = t.siteswap_id)
        OR (lower(c.name) = lower(t.name) AND COALESCE(c.num_props, 0) = COALESCE(t.num_props, 0))
      )
  );

-- name: SeedTrickStats :exec
-- Fills a built-in trick's popularity and difficulty once. replaces is a
-- seeded difficulty the new one may overwrite; a user's publication only
-- gains a missing one.
UPDATE tricks
SET popularity = CASE WHEN popularity = 0 THEN sqlc.arg(popularity)::integer ELSE popularity END,
    difficulty = CASE
        WHEN difficulty IS NULL OR (published_at IS NULL AND difficulty = sqlc.narg(replaces)::smallint)
        THEN COALESCE(sqlc.narg(difficulty)::smallint, difficulty)
        ELSE difficulty
    END
WHERE id = sqlc.arg(id);

-- name: KeepTrickPopularity :exec
-- The survivor of a merge ranks at least as high as what it replaces.
UPDATE tricks t SET popularity = GREATEST(t.popularity, s.popularity)
FROM tricks s
WHERE t.id = sqlc.arg(target) AND s.id = sqlc.arg(source);
