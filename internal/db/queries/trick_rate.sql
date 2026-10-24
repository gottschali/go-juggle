-- name: ListTrickRates :many
-- The rates the user set by hand, for a set of tricks: one query for a
-- page of goals rather than one per trick.
SELECT user_id, trick_id, catches_per_minute, created_at, updated_at
FROM trick_rate
WHERE user_id = $1 AND trick_id = ANY(sqlc.arg(trick_ids)::uuid[]);

-- name: UpsertTrickRate :one
-- Setting a rate again moves it; there is only ever one per (user, trick).
INSERT INTO trick_rate (user_id, trick_id, catches_per_minute, created_at, updated_at)
VALUES ($1, $2, $3, $4, $4)
ON CONFLICT (user_id, trick_id) DO UPDATE
    SET catches_per_minute = excluded.catches_per_minute,
        updated_at = excluded.updated_at
RETURNING user_id, trick_id, catches_per_minute, created_at, updated_at;

-- name: DeleteTrickRate :exec
DELETE FROM trick_rate WHERE user_id = $1 AND trick_id = $2;

-- name: TrickRunRates :many
-- The user's own catches-per-minute per trick, from the runs they
-- measured both ways: catches logs that carry their time. Summed rather
-- than averaged per run, so the longer runs (where the rate is steadiest)
-- weigh more, and folded over all of them so one miscounted run moves
-- the figure little.
--
-- Runs shorter than min_seconds are left out: the first seconds of a run
-- are spent getting the pattern going, so a very short one says more
-- about the start than about the tempo. Observations only, since a
-- summary's time and count need not come from the same attempts.
SELECT
    trick_id,
    COUNT(*)::bigint AS runs,
    SUM(max_value)::numeric AS catches,
    SUM(duration_seconds)::numeric AS seconds
FROM practice_log
WHERE user_id = $1
  AND trick_id = ANY(sqlc.arg(trick_ids)::uuid[])
  AND metric = 'catches'
  AND grain = 'observation'
  AND deleted_at IS NULL
  AND max_value IS NOT NULL
  AND duration_seconds >= sqlc.arg(min_seconds)::numeric
GROUP BY trick_id;
