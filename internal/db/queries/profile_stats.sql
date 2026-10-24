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

-- The alone_* columns fold only the readings of logs that measure one
-- thing: what a goal in the other metric may estimate from without
-- counting a run measured both ways twice (practice_reading).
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
    (SUM(sum_value) / SUM(attempts))::numeric AS mean,
    COALESCE(SUM(attempts) FILTER (WHERE alone), 0)::bigint AS alone_attempts,
    SUM(sum_value) FILTER (WHERE alone)::numeric AS alone_total,
    MAX(max_value) FILTER (WHERE alone)::numeric AS alone_best
FROM practice_reading
WHERE trick_id = $1 AND user_id = $2 AND deleted_at IS NULL
GROUP BY metric;

-- name: TricksStats :many
-- TrickStats for many tricks in one query, so a page of goals costs one
-- round trip instead of one per trick.
SELECT
    trick_id,
    metric,
    SUM(attempts)::bigint AS total_attempts,
    SUM(sum_value)::numeric AS total_value,
    MAX(max_value)::numeric AS best,
    (SUM(sum_value) / SUM(attempts))::numeric AS mean,
    COALESCE(SUM(attempts) FILTER (WHERE alone), 0)::bigint AS alone_attempts,
    SUM(sum_value) FILTER (WHERE alone)::numeric AS alone_total,
    MAX(max_value) FILTER (WHERE alone)::numeric AS alone_best
FROM practice_reading
WHERE trick_id = ANY (sqlc.arg(trick_ids)::uuid[]) AND user_id = sqlc.arg(user_id) AND deleted_at IS NULL
GROUP BY trick_id, metric;

-- name: TricksSideStats :many
-- TricksStats split by hand, for the goals that count one side only.
SELECT
    trick_id,
    side,
    metric,
    SUM(attempts)::bigint AS total_attempts,
    SUM(sum_value)::numeric AS total_value,
    MAX(max_value)::numeric AS best,
    (SUM(sum_value) / SUM(attempts))::numeric AS mean,
    COALESCE(SUM(attempts) FILTER (WHERE alone), 0)::bigint AS alone_attempts,
    SUM(sum_value) FILTER (WHERE alone)::numeric AS alone_total,
    MAX(max_value) FILTER (WHERE alone)::numeric AS alone_best
FROM practice_reading
WHERE trick_id = ANY (sqlc.arg(trick_ids)::uuid[]) AND user_id = sqlc.arg(user_id)
  AND side IS NOT NULL AND deleted_at IS NULL
GROUP BY trick_id, side, metric;

-- name: GlobalStats :one
SELECT
    COUNT(*)::bigint AS total_logs,
    COALESCE(SUM(attempts), 0)::bigint AS total_attempts,
    COUNT(DISTINCT trick_id)::bigint AS tricks_practiced,
    COUNT(DISTINCT session_id)::bigint AS sessions_with_logs
FROM practice_log
WHERE user_id = $1 AND deleted_at IS NULL;

-- name: TrickRecords :one
-- best_at is when the best was first set. recent_median is the typical
-- attempt of the last ten logs: where the user is now, which one fluke or
-- one dropped start barely moves, unlike a mean over every log ever.
SELECT
    MAX(max_value)::numeric AS best_value,
    (array_agg(performed_at ORDER BY max_value DESC NULLS LAST, performed_at))[1]::timestamptz AS best_at,
    (
        SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY recent.value)
        FROM (
            SELECT r.sum_value / r.attempts AS value
            FROM practice_reading r
            WHERE r.trick_id = $1 AND r.user_id = $2 AND r.metric = $3
              AND r.deleted_at IS NULL AND r.sum_value IS NOT NULL
            ORDER BY r.performed_at DESC
            LIMIT 10
        ) recent
    )::numeric AS recent_median,
    MAX(attempts) FILTER (WHERE grain = 'summary')::numeric AS longest_run,
    MAX(performed_at)::timestamptz AS last_practiced_at
FROM practice_reading
WHERE trick_id = $1 AND user_id = $2 AND metric = $3 AND deleted_at IS NULL;

-- name: TricksCombinedStats :many
-- TrickStats and TrickRecords folded over several tricks at once: the
-- record across every trick that shares a pattern, say. One row per
-- metric, as if the tricks were one.
SELECT
    metric,
    SUM(attempts)::bigint AS total_attempts,
    SUM(sum_value)::numeric AS total_value,
    MAX(max_value)::numeric AS best,
    (array_agg(performed_at ORDER BY max_value DESC NULLS LAST, performed_at))[1]::timestamptz AS best_at,
    (SUM(sum_value) / SUM(attempts))::numeric AS mean,
    MAX(attempts) FILTER (WHERE grain = 'summary')::numeric AS longest_run,
    MAX(performed_at)::timestamptz AS last_practiced_at
FROM practice_reading
WHERE trick_id = ANY (sqlc.arg(trick_ids)::uuid[]) AND user_id = sqlc.arg(user_id) AND deleted_at IS NULL
GROUP BY metric;

-- name: LeastRecentlyPracticedTricks :many
-- The user's tricks ordered by staleness: never-logged first, then oldest
-- last-practiced. "The user's tricks" covers the ones they own plus any
-- readable trick they've logged (a built-in one, say). Backs the
-- practice-suggestions widget and the log form's trick picker.
-- With exclude_snoozed, tricks that are not waiting to come back are
-- left out: snoozed, opted out of review, on a schedule that isn't due
-- yet (DueTricksForReview covers those), or already waiting in a plan
-- the user has not run (the "Up next" queue among them), since a trick
-- they have queued needs no suggesting. The suggestions widget uses it,
-- the picker doesn't.
SELECT sqlc.embed(t), MAX(pl.performed_at)::timestamptz AS last_practiced_at
FROM tricks t
LEFT JOIN practice_log pl ON pl.trick_id = t.id AND pl.user_id = sqlc.arg(user_id) AND pl.deleted_at IS NULL
WHERE t.deleted_at IS NULL
  AND (t.owner_id = sqlc.arg(user_id) OR pl.id IS NOT NULL)
  AND NOT (sqlc.arg(exclude_snoozed)::boolean AND EXISTS (
    SELECT 1 FROM trick_review r
    WHERE r.user_id = sqlc.arg(user_id) AND r.trick_id = t.id
      AND (r.opted_out OR r.due_at > now())
  ))
  AND NOT (sqlc.arg(exclude_snoozed)::boolean AND EXISTS (
    SELECT 1 FROM plan_item pi
    JOIN practice_session ps ON ps.id = pi.session_id
    WHERE pi.trick_id = t.id AND pi.deleted_at IS NULL
      AND ps.user_id = sqlc.arg(user_id) AND ps.status = 'planned' AND ps.deleted_at IS NULL
  ))
GROUP BY t.id
ORDER BY last_practiced_at ASC NULLS FIRST
LIMIT sqlc.arg(row_limit);

-- name: DailyActivity :many
-- Per local day (in time zone tz) between from_time and to_time: how many
-- logs and sessions there were and roughly how long was practiced. Time
-- is whichever is larger of the ended sessions' lengths and the logged
-- durations, since a session usually contains its duration logs.
WITH logs AS (
    SELECT (performed_at AT TIME ZONE sqlc.arg(tz)::text)::date AS day,
           COUNT(*) AS logs,
           COALESCE(SUM(sum_value) FILTER (WHERE metric = 'duration'), 0) AS duration_seconds
    FROM practice_reading pl
    WHERE pl.user_id = sqlc.arg(owner_id) AND pl.deleted_at IS NULL
      AND pl.performed_at >= sqlc.arg(from_time) AND pl.performed_at < sqlc.arg(to_time)
    GROUP BY 1
), sessions AS (
    SELECT (started_at AT TIME ZONE sqlc.arg(tz)::text)::date AS day,
           COUNT(*) AS sessions,
           COALESCE(SUM(EXTRACT(EPOCH FROM ended_at - started_at) - paused_seconds) FILTER (WHERE ended_at IS NOT NULL), 0) AS session_seconds
    FROM practice_session ps
    WHERE ps.user_id = sqlc.arg(owner_id) AND ps.deleted_at IS NULL
      AND ps.started_at >= sqlc.arg(from_time) AND ps.started_at < sqlc.arg(to_time)
    GROUP BY 1
)
SELECT
    COALESCE(l.day, s.day)::date AS day,
    COALESCE(l.logs, 0)::bigint AS logs,
    COALESCE(s.sessions, 0)::bigint AS sessions,
    GREATEST(COALESCE(l.duration_seconds, 0), COALESCE(s.session_seconds, 0))::float8 AS seconds
FROM logs l
FULL OUTER JOIN sessions s ON s.day = l.day
ORDER BY 1;

-- name: ActiveDays :many
-- Every local day (in time zone tz) with a log or a session, newest
-- first: what streaks are counted from. Planned sessions have no
-- started_at and must not count: a plan is not practice.
SELECT DISTINCT day::date AS day FROM (
    SELECT (performed_at AT TIME ZONE sqlc.arg(tz)::text)::date AS day
    FROM practice_log pl WHERE pl.user_id = sqlc.arg(owner_id) AND pl.deleted_at IS NULL
    UNION
    SELECT (started_at AT TIME ZONE sqlc.arg(tz)::text)::date AS day
    FROM practice_session ps
    WHERE ps.user_id = sqlc.arg(owner_id) AND ps.deleted_at IS NULL AND ps.started_at IS NOT NULL
) d
ORDER BY 1 DESC;
