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
-- measured both ways: a catches log and a duration log sharing a run_id.
-- Summed rather than averaged per run, so the longer runs (where the
-- rate is steadiest) weigh more, and folded over all of them so one
-- miscounted run moves the figure little.
--
-- Runs shorter than min_seconds are left out: the first seconds of a run
-- are spent getting the pattern going, so a very short one says more
-- about the start than about the tempo.
SELECT
    c.trick_id,
    COUNT(*)::bigint AS runs,
    SUM(c.max_value)::numeric AS catches,
    SUM(d.max_value)::numeric AS seconds
FROM practice_log c
JOIN practice_log d
    ON d.run_id = c.run_id
   AND d.user_id = c.user_id
   AND d.trick_id = c.trick_id
   AND d.metric = 'duration'
   AND d.deleted_at IS NULL
   AND d.max_value IS NOT NULL
WHERE c.user_id = $1
  AND c.trick_id = ANY(sqlc.arg(trick_ids)::uuid[])
  AND c.metric = 'catches'
  AND c.deleted_at IS NULL
  AND c.run_id IS NOT NULL
  AND c.max_value IS NOT NULL
  AND d.max_value >= sqlc.arg(min_seconds)::numeric
GROUP BY c.trick_id;
