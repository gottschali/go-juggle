-- name: CreateOrbit :one
INSERT INTO orbits (id, siteswap_id, notation, num_props)
VALUES ($1, $2, $3, $4)
RETURNING *;

-- name: ListOrbitsBySiteswap :many
SELECT * FROM orbits WHERE siteswap_id = $1 ORDER BY notation;
