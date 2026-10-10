-- name: SnoozeTrick :one
INSERT INTO trick_snoozes (user_id, trick_id, until, created_at)
VALUES ($1, $2, $3, $4)
ON CONFLICT (user_id, trick_id) DO UPDATE
    SET until = excluded.until, created_at = excluded.created_at
RETURNING *;

-- name: UnsnoozeTrick :exec
DELETE FROM trick_snoozes WHERE user_id = $1 AND trick_id = $2;

-- name: DeleteExpiredSnoozes :exec
-- An expired snooze hides nothing, so snoozing again clears the user's
-- old ones rather than keeping a row per trick ever snoozed.
DELETE FROM trick_snoozes WHERE user_id = $1 AND until <= $2;
