-- Associative rollups, per #87: best=MAX(max_value),
-- mean=SUM(sum_value)/SUM(attempts).
-- Never a stored avg -- these mix observations and summaries with no
-- branching. GROUP BY guarantees at least one row per group, and attempts
-- is CHECKed >= 1, so SUM(attempts) is never zero/null within a group --
-- but the aggregates themselves (mean for a metric with no sum_value ever
-- set, any of these when a trick/metric has zero matching logs) can
-- legitimately be NULL, so every one is cast to ::numeric rather than
-- ::float8/::int: sqlc maps ::numeric to pgtype.Numeric (nullable-safe,
-- has a Valid field), whereas a primitive-forcing cast generates a bare
-- Go float64/int32 that panics scanning a real NULL result. Verified
-- against a fresh trick with no logs. Converted to *float64/*int32 at the
-- service layer.

-- name: TrickStats :many
-- total_value is the cumulative sum_value across all logs for a metric
-- (e.g. total catches) -- distinct from total_attempts, which is just a
-- count of logged entries and is always 1-per-log for observation-grain
-- rows. NULL only when no log for the metric recorded a value.
SELECT
    metric,
    SUM(attempts)::bigint AS total_attempts,
    SUM(sum_value)::numeric AS total_value,
    MAX(max_value)::numeric AS best,
    (SUM(sum_value) / SUM(attempts))::numeric AS mean
FROM practice_log
WHERE trick_id = $1 AND user_id = $2 AND deleted_at IS NULL
GROUP BY metric;

-- name: GlobalStats :one
SELECT
    COUNT(*)::bigint AS total_logs,
    COALESCE(SUM(attempts), 0)::bigint AS total_attempts,
    COUNT(DISTINCT trick_id)::bigint AS tricks_practiced,
    COUNT(DISTINCT session_id)::bigint AS sessions_with_logs
FROM practice_log
WHERE user_id = $1 AND deleted_at IS NULL;

-- name: TrickRecords :one
SELECT
    MAX(max_value)::numeric AS best_value,
    MAX(attempts) FILTER (WHERE grain = 'summary')::numeric AS longest_run,
    MAX(performed_at)::timestamptz AS last_practiced_at
FROM practice_log
WHERE trick_id = $1 AND user_id = $2 AND metric = $3 AND deleted_at IS NULL;

-- name: LeastRecentlyPracticedTricks :many
-- The user's tricks ordered by staleness: never-logged first, then oldest
-- last-practiced. "The user's tricks" covers the ones they own plus any
-- readable trick they've logged (a built-in one, say). Backs the
-- practice-suggestions widget and the log form's trick picker.
SELECT sqlc.embed(t), MAX(pl.performed_at)::timestamptz AS last_practiced_at
FROM tricks t
LEFT JOIN practice_log pl ON pl.trick_id = t.id AND pl.user_id = sqlc.arg(user_id) AND pl.deleted_at IS NULL
WHERE t.deleted_at IS NULL
  AND (t.owner_id = sqlc.arg(user_id) OR pl.id IS NOT NULL)
GROUP BY t.id
ORDER BY last_practiced_at ASC NULLS FIRST
LIMIT sqlc.arg(row_limit);
