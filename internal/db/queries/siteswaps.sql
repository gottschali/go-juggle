-- name: CreateSiteswap :one
INSERT INTO siteswaps (
    id, notation, num_props, period, max_throw, is_excited, is_prime, is_multiplex, is_sync,
    is_passing, multiplex, jugglers, heights, orbits, info, analysis_version
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
RETURNING id;

-- name: UpdateSiteswapAnalysis :exec
-- Rewrites the facts computed from a row's notation, after the library's
-- analysis changed.
UPDATE siteswaps
SET num_props = $2, period = $3, max_throw = $4, is_excited = $5, is_prime = $6,
    is_multiplex = $7, is_sync = $8, is_passing = $9, multiplex = $10, jugglers = $11,
    heights = $12, orbits = $13, info = $14, analysis_version = $15
WHERE id = $1;

-- name: ListStaleSiteswaps :many
SELECT id, notation FROM siteswaps WHERE analysis_version < sqlc.arg(version)::int;

-- name: GetSiteswapByNotation :one
SELECT id, notation, num_props FROM siteswaps WHERE notation = $1;

-- name: ListSiteswapNotations :many
SELECT id, notation, num_props FROM siteswaps WHERE id = ANY(sqlc.arg(ids)::uuid[]);

-- name: ListSiteswapFacts :many
-- What a table of tricks filters a pattern by.
SELECT id, notation, num_props, period, max_throw, is_excited, is_prime, is_multiplex, is_sync,
    is_passing, multiplex, jugglers, heights, orbits, info
FROM siteswaps WHERE id = ANY(sqlc.arg(ids)::uuid[]);

-- name: GetSiteswap :one
SELECT id, notation, num_props FROM siteswaps WHERE id = $1;

-- name: RenameSiteswap :exec
-- Moves a row to its pattern's canonical notation, while no row has it.
UPDATE siteswaps SET notation = $2 WHERE id = $1;

-- name: DeleteSiteswap :exec
-- Only for a row no trick points at any more.
DELETE FROM siteswaps WHERE id = $1;
