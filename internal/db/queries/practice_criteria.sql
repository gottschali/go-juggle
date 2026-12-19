-- name: UpsertPracticeCriterion :one
-- One live criterion per (user, trick), so setting it again edits the
-- one that is there. The partial unique index is the conflict target.
INSERT INTO practice_criterion (id, user_id, trick_id, metric, stat, comparator, target, side, created_at, created_by, updated_at, updated_by, prop)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $9, $10, sqlc.narg(prop))
ON CONFLICT (user_id, trick_id) WHERE deleted_at IS NULL DO UPDATE
    SET metric = excluded.metric, stat = excluded.stat, comparator = excluded.comparator,
        target = excluded.target, side = excluded.side, prop = excluded.prop,
        updated_at = excluded.updated_at, updated_by = excluded.updated_by
RETURNING *;

-- name: GetPracticeCriterion :one
SELECT * FROM practice_criterion
WHERE user_id = $1 AND trick_id = $2 AND deleted_at IS NULL;

-- name: ListPracticeCriteriaByUser :many
SELECT * FROM practice_criterion WHERE user_id = $1 AND deleted_at IS NULL;

-- name: ListPracticeCriteriaForTricks :many
-- The user's criteria for a set of tricks, for grading a whole session
-- or rendering a plan without a query per entry.
SELECT * FROM practice_criterion
WHERE user_id = sqlc.arg(user_id) AND trick_id = ANY(sqlc.arg(trick_ids)::uuid[]) AND deleted_at IS NULL;

-- name: SoftDeletePracticeCriterion :exec
UPDATE practice_criterion SET deleted_at = $3, deleted_by = $4, updated_at = $3, updated_by = $4
WHERE user_id = $1 AND trick_id = $2 AND deleted_at IS NULL;

-- name: SessionTrickStats :many
-- What a session achieved per trick, metric, side and prop (the one the
-- logs count as): every number a
-- criterion_stat can read, folded over observations and summaries alike.
-- Grouped by side so a one-sided criterion can read only its own side.
-- Also what the live session's gates are measured against -- a duration
-- gate's remaining budget is target - total.
SELECT
    trick_id,
    metric,
    side,
    prop,
    MAX(max_value)::numeric AS best,
    (SUM(sum_value) / NULLIF(SUM(attempts), 0))::numeric AS mean,
    COALESCE(SUM(sum_value), 0)::numeric AS total,
    SUM(attempts)::bigint AS attempts,
    MAX(performed_at)::timestamptz AS last_performed_at
FROM practice_reading
WHERE session_id = $1 AND deleted_at IS NULL
GROUP BY trick_id, metric, side, prop;

-- name: SessionBestsForTrick :many
-- The user's best value per session on a trick since a given time: what
-- a criterion is suggested from. A session-less log counts as its own
-- session, so a quick log is not lost. The median of these is a bar the
-- user clears in a typical session, which is what a recurring criterion
-- wants -- an all-time best would set a bar that was met once.
WITH session_bests AS (
    SELECT metric,
           COALESCE(session_id, id) AS bucket,
           MAX(max_value) AS best
    FROM practice_reading
    WHERE trick_id = sqlc.arg(trick_id) AND user_id = sqlc.arg(user_id)
      AND deleted_at IS NULL AND max_value IS NOT NULL
      AND performed_at >= sqlc.arg(since)
      AND (NOT sqlc.arg(one_side)::boolean OR side = sqlc.narg(side))
      AND (sqlc.narg(prop)::prop_kind IS NULL OR prop = sqlc.narg(prop))
    GROUP BY metric, bucket
)
SELECT
    metric,
    COUNT(*)::bigint AS sessions,
    MAX(best)::numeric AS best,
    (percentile_cont(0.5) WITHIN GROUP (ORDER BY best))::numeric AS typical
FROM session_bests
GROUP BY metric;
