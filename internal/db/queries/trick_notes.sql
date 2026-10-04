-- name: GetTrickNote :one
SELECT * FROM trick_notes WHERE user_id = $1 AND trick_id = $2;

-- name: UpsertTrickNote :one
INSERT INTO trick_notes (user_id, trick_id, note, difficulty, created_at, updated_at)
VALUES ($1, $2, $3, $4, $5, $5)
ON CONFLICT (user_id, trick_id) DO UPDATE
    SET note = excluded.note, difficulty = excluded.difficulty, updated_at = excluded.updated_at
RETURNING *;

-- name: DeleteTrickNote :exec
DELETE FROM trick_notes WHERE user_id = $1 AND trick_id = $2;
