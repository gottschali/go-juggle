-- name: CreateTrick :one
INSERT INTO tricks (
    id, owner_id, name, siteswap_id, description, difficulty, num_props,
    created_at, created_by, updated_at, updated_by, animation
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $8, $9, sqlc.narg(animation))
RETURNING *;

-- name: GetTrick :one
SELECT * FROM tricks WHERE id = $1 AND deleted_at IS NULL;

-- name: GetTrickByOwnerName :one
SELECT * FROM tricks WHERE owner_id = $1 AND name = $2 AND deleted_at IS NULL;

-- name: IsTrickReadable :one
-- A user can read a trick they own, or any trick on a live list that is
-- public or theirs. Writing stays owner-only; this only gates reads (and
-- the per-user data hanging off a trick: notes, logs, goals, tags).
SELECT EXISTS (
    SELECT 1 FROM tricks t
    WHERE t.id = sqlc.arg(trick_id) AND t.deleted_at IS NULL
      AND (
        t.owner_id = sqlc.arg(user_id)
        OR EXISTS (
            SELECT 1 FROM trick_list_items i
            JOIN trick_lists l ON l.id = i.trick_list_id
            WHERE i.trick_id = t.id AND i.deleted_at IS NULL AND l.deleted_at IS NULL
              AND (l.visibility = 'public' OR l.user_id = sqlc.arg(user_id))
        )
      )
)::boolean AS readable;

-- name: ListTricksByOwner :many
SELECT * FROM tricks WHERE owner_id = $1 AND deleted_at IS NULL ORDER BY name;

-- name: ListReadableTricks :many
-- Every trick the user can read (see IsTrickReadable): their own plus
-- those on public lists and their own lists. Pickers use it to offer
-- built-in tricks alongside the user's.
SELECT * FROM tricks t
WHERE t.deleted_at IS NULL
  AND (
    t.owner_id = sqlc.arg(user_id)
    OR EXISTS (
        SELECT 1 FROM trick_list_items i
        JOIN trick_lists l ON l.id = i.trick_list_id
        WHERE i.trick_id = t.id AND i.deleted_at IS NULL AND l.deleted_at IS NULL
          AND (l.visibility = 'public' OR l.user_id = sqlc.arg(user_id))
    )
  )
ORDER BY t.name;

-- name: UpdateTrickName :one
UPDATE tricks SET name = $2, updated_at = $3, updated_by = $4
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: UpdateTrick :one
UPDATE tricks
SET name = $2, siteswap_id = $3, description = $4, difficulty = $5, num_props = $6,
    updated_at = $7, updated_by = $8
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
