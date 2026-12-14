-- name: AdoptTrickLibrary :exec
INSERT INTO trick_library (user_id, trick_id, added_at, archived_at)
SELECT sqlc.arg(account)::uuid, trick_id, added_at, archived_at
FROM trick_library WHERE user_id = sqlc.arg(guest)::uuid
ORDER BY trick_id
ON CONFLICT (user_id, trick_id) DO UPDATE
SET added_at = LEAST(trick_library.added_at, EXCLUDED.added_at),
    archived_at = CASE WHEN trick_library.archived_at IS NOT NULL AND EXCLUDED.archived_at IS NOT NULL
                       THEN GREATEST(trick_library.archived_at, EXCLUDED.archived_at) END;

-- name: MergeTrickLibrary :exec
WITH source_entries AS (
    DELETE FROM trick_library WHERE trick_id = sqlc.arg(source)::uuid
    RETURNING user_id, added_at, archived_at
)
INSERT INTO trick_library (user_id, trick_id, added_at, archived_at)
SELECT e.user_id, t.id, e.added_at, e.archived_at
FROM source_entries e
JOIN tricks t ON t.id = sqlc.arg(target)::uuid AND t.deleted_at IS NULL
WHERE t.owner_id = e.user_id OR t.visibility = 'public'
ORDER BY e.user_id
ON CONFLICT (user_id, trick_id) DO UPDATE
SET added_at = LEAST(trick_library.added_at, EXCLUDED.added_at),
    archived_at = CASE WHEN trick_library.archived_at IS NOT NULL AND EXCLUDED.archived_at IS NOT NULL
                       THEN GREATEST(trick_library.archived_at, EXCLUDED.archived_at) END;

-- name: GetTrickLibraryEntry :one
SELECT l.* FROM trick_library l
JOIN tricks t ON t.id = l.trick_id
WHERE l.user_id = $1 AND l.trick_id = $2 AND t.deleted_at IS NULL
  AND (t.owner_id = l.user_id OR t.visibility = 'public');

-- name: SetTrickLibraryArchived :one
WITH eligible AS (
    SELECT id FROM tricks
    WHERE id = sqlc.arg(trick_id)::uuid AND deleted_at IS NULL
      AND (owner_id = sqlc.arg(user_id)::uuid OR visibility = 'public')
    FOR SHARE
)
UPDATE trick_library l
SET archived_at = CASE WHEN sqlc.arg(archived)::boolean THEN COALESCE(l.archived_at, now()) END
FROM eligible t
WHERE l.user_id = sqlc.arg(user_id)::uuid AND l.trick_id = t.id
RETURNING l.*;

-- name: HasTrickData :one
-- Whether user keeps anything on a trick: logs, goals, notes, tags and so on.
SELECT EXISTS (
    SELECT 1 FROM trick_library_usage
    WHERE user_id = sqlc.arg(user_id)::uuid AND trick_id = sqlc.arg(trick_id)::uuid
);
