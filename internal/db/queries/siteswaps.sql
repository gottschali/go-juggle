-- name: CreateSiteswap :one
INSERT INTO siteswaps (id, notation, num_props, period, max_throw, is_excited, is_prime, is_multiplex, is_sync)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
RETURNING *;

-- name: GetSiteswapByNotation :one
SELECT * FROM siteswaps WHERE notation = $1;

-- name: ListSiteswapNotations :many
SELECT id, notation, num_props FROM siteswaps WHERE id = ANY(sqlc.arg(ids)::uuid[]);

-- name: GetSiteswap :one
SELECT * FROM siteswaps WHERE id = $1;
