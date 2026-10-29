-- name: ListTriviaByPattern :many
-- The facts about a pattern and its rotations: built-in ones first (in
-- the data's order of notation), then admins' oldest first.
SELECT id, notation, pattern, title, description, link_url, image_path, image_credit, image_source,
    builtin_key, created_at, created_by, updated_at, updated_by
FROM siteswap_trivia
WHERE pattern = $1
ORDER BY builtin_key IS NULL, notation, created_at, id;

-- name: GetTrivia :one
SELECT id, notation, pattern, title, description, link_url, image_path, image_credit, image_source,
    builtin_key, created_at, created_by, updated_at, updated_by
FROM siteswap_trivia
WHERE id = $1;

-- name: CreateTrivia :one
INSERT INTO siteswap_trivia (
    id, notation, pattern, title, description, link_url, image_path, image_credit, image_source,
    created_at, created_by, updated_at, updated_by
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $10, $11)
RETURNING id, notation, pattern, title, description, link_url, image_path, image_credit, image_source,
    builtin_key, created_at, created_by, updated_at, updated_by;

-- name: UpdateTrivia :one
-- Edits an admin's fact; built-in ones are left to the data.
UPDATE siteswap_trivia
SET notation = $2, pattern = $3, title = $4, description = $5, link_url = $6, image_path = $7,
    image_credit = $8, image_source = $9, updated_at = $10, updated_by = $11
WHERE id = $1 AND builtin_key IS NULL
RETURNING id, notation, pattern, title, description, link_url, image_path, image_credit, image_source,
    builtin_key, created_at, created_by, updated_at, updated_by;

-- name: DeleteTrivia :execrows
DELETE FROM siteswap_trivia WHERE id = $1 AND builtin_key IS NULL;

-- name: UpsertBuiltinTrivia :execrows
-- Adds a built-in fact, or brings it in line with the data. Counts only
-- rows that actually changed.
INSERT INTO siteswap_trivia (
    id, notation, pattern, title, description, link_url, image_path, image_credit, image_source,
    builtin_key, created_at, created_by, updated_at, updated_by
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $11, $12)
ON CONFLICT (builtin_key) DO UPDATE
SET notation = EXCLUDED.notation, pattern = EXCLUDED.pattern, title = EXCLUDED.title,
    description = EXCLUDED.description, link_url = EXCLUDED.link_url, image_path = EXCLUDED.image_path,
    image_credit = EXCLUDED.image_credit, image_source = EXCLUDED.image_source,
    updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by
WHERE (siteswap_trivia.notation, siteswap_trivia.pattern, siteswap_trivia.title, siteswap_trivia.description,
    siteswap_trivia.link_url, siteswap_trivia.image_path, siteswap_trivia.image_credit, siteswap_trivia.image_source)
    IS DISTINCT FROM (EXCLUDED.notation, EXCLUDED.pattern, EXCLUDED.title, EXCLUDED.description,
    EXCLUDED.link_url, EXCLUDED.image_path, EXCLUDED.image_credit, EXCLUDED.image_source);

-- name: DeleteBuiltinTriviaExcept :execrows
-- Removes the built-in facts the data no longer has.
DELETE FROM siteswap_trivia
WHERE builtin_key IS NOT NULL AND NOT (builtin_key = ANY(sqlc.arg(keep)::text[]));

-- name: ListTriviaPatterns :many
SELECT id, notation, pattern FROM siteswap_trivia;

-- name: SetTriviaPattern :exec
-- Files a fact under its notation's canonical form again, after that changed.
UPDATE siteswap_trivia SET pattern = $2 WHERE id = $1;
