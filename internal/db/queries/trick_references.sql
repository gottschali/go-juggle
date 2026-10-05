-- name: CreateTrickReference :one
INSERT INTO trick_references (id, from_trick_id, to_trick_id, kind, created_at, created_by)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING *;

-- name: GetTrickReference :one
SELECT * FROM trick_references WHERE id = $1 AND deleted_at IS NULL;

-- name: ListReferencesForTrick :many
SELECT * FROM trick_references
WHERE from_trick_id = $1 AND deleted_at IS NULL
ORDER BY kind, to_trick_id;

-- name: ListReferenceTargets :many
-- A trick's outgoing references with the trick each one points at. Targets
-- that were deleted drop out.
SELECT r.id, r.kind, sqlc.embed(t)
FROM trick_references r
JOIN tricks t ON t.id = r.to_trick_id
WHERE r.from_trick_id = $1 AND r.deleted_at IS NULL AND t.deleted_at IS NULL
ORDER BY r.kind, t.name;

-- name: SoftDeleteTrickReference :exec
UPDATE trick_references SET deleted_at = $2, deleted_by = $3 WHERE id = $1;

-- name: ListReferenceSources :many
-- A trick's incoming references (the backlinks) with the trick each one
-- comes from. Sources that were deleted drop out.
SELECT r.id, r.kind, sqlc.embed(t)
FROM trick_references r
JOIN tricks t ON t.id = r.from_trick_id
WHERE r.to_trick_id = $1 AND r.deleted_at IS NULL AND t.deleted_at IS NULL
ORDER BY r.kind, t.name;

-- name: ListReferencesTouching :many
-- Every live reference between live tricks with at least one end among
-- ids: the edges of a graph of those tricks' relations.
SELECT r.id, r.from_trick_id, r.to_trick_id, r.kind
FROM trick_references r
JOIN tricks f ON f.id = r.from_trick_id AND f.deleted_at IS NULL
JOIN tricks t ON t.id = r.to_trick_id AND t.deleted_at IS NULL
WHERE r.deleted_at IS NULL
  AND (r.from_trick_id = ANY(sqlc.arg(ids)::uuid[]) OR r.to_trick_id = ANY(sqlc.arg(ids)::uuid[]))
ORDER BY r.created_at, r.id;
