-- name: ListPracticeImportMatches :many
SELECT sqlc.embed(t), COALESCE(s.notation, '')::text AS notation, COALESCE(s.num_props, t.num_props, 0)::smallint AS num_props
FROM tricks t
LEFT JOIN siteswaps s ON s.id = t.siteswap_id
WHERE t.visibility = 'public' AND t.deleted_at IS NULL
  AND (s.notation = ANY(sqlc.arg(patterns)::text[]) OR lower(t.name) = ANY(sqlc.arg(names)::text[]));

-- name: LockPracticeImportTrick :one
-- Hold the visibility and ownership check until the import commits.
SELECT * FROM tricks
WHERE id = $1 AND deleted_at IS NULL AND (owner_id = $2 OR visibility = 'public')
FOR SHARE;
