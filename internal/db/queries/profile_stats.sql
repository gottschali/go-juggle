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
-- rows. NULL only when no log for the metric recorded a value. A row per
-- prop the logs count as, since the prop changes the record (ADR 0014).
SELECT
    prop,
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
GROUP BY prop, metric
ORDER BY prop NULLS LAST, metric;

-- name: TricksGoalStats :many
-- TrickStats for many tricks in one query, so a page of goals costs one
-- round trip instead of one per trick: a row per trick and metric over
-- all its logs, and per hand, per prop and per hand and prop, for the
-- goals that count only those. A NULL side or prop is the row over every
-- side or prop; the logs that name no side, or count as no prop, are not
-- a row of their own, since no goal reads them alone.
SELECT
    trick_id,
    side,
    prop,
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
GROUP BY trick_id, metric, GROUPING SETS ((), (side), (prop), (side, prop))
HAVING (GROUPING(side) = 1 OR side IS NOT NULL) AND (GROUPING(prop) = 1 OR prop IS NOT NULL);

-- name: MatchTricksByPractice :many
-- Records are all-time personal bests, even when the practice window is set.
SELECT t.id
FROM tricks t
LEFT JOIN LATERAL (
    SELECT MAX(r.max_value)::numeric AS best
    FROM practice_reading r
    WHERE r.trick_id = t.id AND r.user_id = sqlc.arg(user_id)
      AND r.deleted_at IS NULL AND r.metric = sqlc.narg(record_metric)::metric
      AND (sqlc.narg(record_side)::hand_side IS NULL OR r.side = sqlc.narg(record_side))
) record ON sqlc.narg(record_metric)::metric IS NOT NULL
WHERE t.owner_id = sqlc.arg(user_id) AND t.deleted_at IS NULL
  AND (
    sqlc.narg(record_metric)::metric IS NULL
    OR (
      record.best IS NOT NULL
      AND (sqlc.narg(record_min)::numeric IS NULL OR record.best >= sqlc.narg(record_min))
      AND (sqlc.narg(record_max)::numeric IS NULL OR record.best <= sqlc.narg(record_max))
    )
  )
  AND (
    sqlc.arg(practice_mode)::text = ''
    OR (sqlc.arg(practice_mode) = 'during') = EXISTS (
      SELECT 1
      FROM practice_log l
      WHERE l.trick_id = t.id AND l.user_id = sqlc.arg(user_id) AND l.deleted_at IS NULL
        AND (sqlc.narg(practiced_from)::timestamptz IS NULL OR l.performed_at >= sqlc.narg(practiced_from))
        AND (sqlc.narg(practiced_until)::timestamptz IS NULL OR l.performed_at < sqlc.narg(practiced_until))
    )
  );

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
-- Over the logs that count as prop (NULL: the ones that count as none).
SELECT
    MAX(max_value)::numeric AS best_value,
    (array_agg(performed_at ORDER BY max_value DESC NULLS LAST, performed_at))[1]::timestamptz AS best_at,
    (
        SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY recent.value)
        FROM (
            SELECT r.sum_value / r.attempts AS value
            FROM practice_reading r
            WHERE r.trick_id = $1 AND r.user_id = $2 AND r.metric = $3
              AND r.prop IS NOT DISTINCT FROM sqlc.narg(prop)::prop_kind
              AND r.deleted_at IS NULL AND r.sum_value IS NOT NULL
            ORDER BY r.performed_at DESC
            LIMIT 10
        ) recent
    )::numeric AS recent_median,
    MAX(attempts) FILTER (WHERE grain = 'summary')::numeric AS longest_run,
    MAX(performed_at)::timestamptz AS last_practiced_at
FROM practice_reading
WHERE trick_id = $1 AND user_id = $2 AND metric = $3 AND deleted_at IS NULL
  AND prop IS NOT DISTINCT FROM sqlc.narg(prop)::prop_kind;

-- name: TricksCombinedStats :many
-- TrickStats and TrickRecords folded over several tricks at once: the
-- record across every trick that shares a pattern, say. One row per
-- prop the logs count as and metric, as if the tricks were one: the prop
-- changes the record (ADR 0014).
SELECT
    prop,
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
GROUP BY prop, metric
ORDER BY prop NULLS LAST, metric;

-- name: LeastRecentlyPracticedTricks :many
-- The user's tricks ordered by staleness: never-logged first, then oldest
-- last-practiced. Include library entries and older shared tricks the user
-- has logged. Backs the
-- practice-suggestions widget and the log form's trick picker.
-- With exclude_snoozed, tricks that are not waiting to come back are
-- left out: snoozed, opted out of review, on a schedule that isn't due
-- yet (DueTricksForReview covers those), or already waiting in a plan
-- the user has not run (the "Up next" queue among them), since a trick
-- they have queued needs no suggesting. The suggestions widget uses it,
-- the picker doesn't.
SELECT sqlc.embed(t), MAX(pl.performed_at)::timestamptz AS last_practiced_at,
       (COUNT(DISTINCT (pl.performed_at AT TIME ZONE 'UTC')::date)
           FILTER (WHERE pl.performed_at BETWEEN now() - interval '3 months' AND now()))::int AS recent_practice_days
FROM tricks t
LEFT JOIN practice_log pl ON pl.trick_id = t.id AND pl.user_id = sqlc.arg(user_id) AND pl.deleted_at IS NULL
WHERE t.deleted_at IS NULL
  AND (t.owner_id = sqlc.arg(user_id) OR pl.id IS NOT NULL OR EXISTS (
    SELECT 1 FROM trick_library l
    WHERE l.user_id = sqlc.arg(user_id) AND l.trick_id = t.id AND l.archived_at IS NULL
      AND t.visibility = 'public'
  ))
  AND NOT EXISTS (
    SELECT 1 FROM trick_library l
    WHERE l.user_id = sqlc.arg(user_id) AND l.trick_id = t.id AND l.archived_at IS NOT NULL
  )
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

-- name: AllTimeHighlights :one
WITH logs AS (
    SELECT r.*, t.deleted_at AS trick_deleted_at, s.period, s.max_throw,
           COALESCE(t.num_props, s.num_props) AS props
    FROM practice_reading r
    JOIN tricks t ON t.id = r.trick_id
    LEFT JOIN siteswaps s ON s.id = t.siteswap_id
    WHERE r.user_id = sqlc.arg(owner_id) AND r.deleted_at IS NULL
      AND (r.session_id IS NULL OR EXISTS (
          SELECT 1 FROM practice_session ps WHERE ps.id = r.session_id AND ps.deleted_at IS NULL
      ))
), longest AS (
    SELECT id, trick_id, session_id, max_value
    FROM logs WHERE metric = 'duration' AND max_value IS NOT NULL
    ORDER BY max_value DESC, performed_at, id LIMIT 1
), period AS (
    SELECT id, trick_id, session_id, period
    FROM logs WHERE period IS NOT NULL AND trick_deleted_at IS NULL
    ORDER BY period DESC, performed_at, id LIMIT 1
), qualified AS (
    SELECT id, trick_id, session_id, props
    FROM logs WHERE metric = 'catches' AND props > 0 AND max_value >= 2 * props
        AND trick_deleted_at IS NULL
    ORDER BY props DESC, performed_at, id LIMIT 1
), highest AS (
    SELECT t.id AS trick_id, s.max_throw
    FROM tricks t JOIN siteswaps s ON s.id = t.siteswap_id
    WHERE t.owner_id = sqlc.arg(owner_id) AND t.deleted_at IS NULL
    ORDER BY s.max_throw DESC, t.id LIMIT 1
), totals AS (
    SELECT COALESCE(SUM(sum_value) FILTER (WHERE metric = 'catches'), 0)::float8 AS catches,
           COALESCE(SUM(sum_value) FILTER (WHERE metric = 'duration'), 0)::float8 AS seconds
    FROM logs
), sessions AS (
    SELECT started_at, latitude FROM practice_session
    WHERE user_id = sqlc.arg(owner_id) AND deleted_at IS NULL AND started_at IS NOT NULL
)
SELECT totals.catches, totals.seconds,
    (SELECT COUNT(*) FROM tricks candidate WHERE candidate.owner_id = sqlc.arg(owner_id) AND candidate.deleted_at IS NULL)::bigint AS tricks_created,
    (SELECT COUNT(*) FROM trick_lists catalog_list WHERE catalog_list.user_id = sqlc.arg(owner_id) AND catalog_list.deleted_at IS NULL)::bigint AS lists_created,
    (SELECT COUNT(*) FROM goal catalog_goal WHERE catalog_goal.user_id = sqlc.arg(owner_id) AND catalog_goal.deleted_at IS NULL)::bigint AS goals_created,
    (SELECT COUNT(*) FROM sessions)::bigint AS sessions,
    (EXISTS (SELECT 1 FROM sessions WHERE latitude IS NOT NULL))::int AS has_map_pin,
    (SELECT COUNT(*) FROM (
        SELECT (started_at AT TIME ZONE sqlc.arg(tz)::text)::date FROM sessions
        UNION
        SELECT (performed_at AT TIME ZONE sqlc.arg(tz)::text)::date FROM logs
    ) d)::bigint AS days,
    (SELECT max_value FROM longest)::numeric AS longest_run,
    (SELECT trick_id FROM longest)::uuid AS longest_trick,
    (SELECT session_id FROM longest)::uuid AS longest_session,
    (SELECT id FROM longest)::uuid AS longest_log,
    COALESCE((SELECT period FROM period), 0)::int AS period,
    (SELECT trick_id FROM period)::uuid AS period_trick,
    (SELECT session_id FROM period)::uuid AS period_session,
    (SELECT id FROM period)::uuid AS period_log,
    COALESCE((SELECT props FROM qualified), 0)::int AS qualified,
    (SELECT trick_id FROM qualified)::uuid AS qualified_trick,
    (SELECT session_id FROM qualified)::uuid AS qualified_session,
    (SELECT id FROM qualified)::uuid AS qualified_log,
    COALESCE((SELECT max_throw FROM highest), 0)::int AS highest_throw,
    (SELECT trick_id FROM highest)::uuid AS highest_trick
FROM totals;

-- name: PracticePropMix :many
-- Attempts per prop the logs count as (practice_reading.prop), NULL for
-- the ones that count as none. qualified is the most props of a pattern
-- held for at least twice as many catches.
WITH props AS (
    SELECT r.attempts, r.metric, r.max_value, COALESCE(t.num_props, s.num_props) AS count, r.prop
    FROM practice_reading r
    JOIN tricks t ON t.id = r.trick_id AND t.deleted_at IS NULL
    LEFT JOIN siteswaps s ON s.id = t.siteswap_id
    WHERE r.user_id = $1 AND r.deleted_at IS NULL
      AND (r.metric = 'catches' OR r.alone)
      AND (r.session_id IS NULL OR EXISTS (
          SELECT 1 FROM practice_session ps WHERE ps.id = r.session_id AND ps.deleted_at IS NULL
      ))
)
SELECT COALESCE(prop::text, 'unknown')::text AS prop, SUM(attempts)::bigint AS attempts,
       COALESCE(MAX(count) FILTER (WHERE metric = 'catches' AND max_value >= 2 * count), 0)::int AS qualified
FROM props GROUP BY 1 ORDER BY 1;

-- name: BadgeStats :one
-- What the badges need beyond the highlights. Props are per juggler, so a
-- passing pattern counts towards neither flashes nor qualifiers.
WITH logs AS (
    SELECT r.metric, r.max_value, r.prop, s.is_multiplex, s.is_sync,
           CASE WHEN COALESCE(s.is_passing, false) THEN 0 ELSE COALESCE(t.num_props, s.num_props, 0) END AS props
    FROM practice_reading r
    JOIN tricks t ON t.id = r.trick_id AND t.deleted_at IS NULL
    LEFT JOIN siteswaps s ON s.id = t.siteswap_id
    WHERE r.user_id = sqlc.arg(owner_id) AND r.deleted_at IS NULL
      AND (r.session_id IS NULL OR EXISTS (
          SELECT 1 FROM practice_session ps WHERE ps.id = r.session_id AND ps.deleted_at IS NULL
      ))
), library AS (
    SELECT t.prop, s.is_passing
    FROM trick_library l
    JOIN tricks t ON t.id = l.trick_id AND t.deleted_at IS NULL
        AND (t.owner_id = l.user_id OR t.visibility = 'public')
    LEFT JOIN siteswaps s ON s.id = t.siteswap_id
    WHERE l.user_id = sqlc.arg(owner_id) AND l.archived_at IS NULL
), props AS (
    -- Most tricks name no prop: one logged with clubs is a club trick too.
    SELECT prop FROM library WHERE prop IS NOT NULL
    UNION
    SELECT prop FROM logs WHERE prop IS NOT NULL
), lists AS (
    SELECT visibility FROM trick_lists candidate
    WHERE candidate.user_id = sqlc.arg(owner_id) AND candidate.deleted_at IS NULL
), profile AS (
    SELECT public, picture_url, picture_media_id, links FROM user_profile up WHERE up.user_id = sqlc.arg(owner_id)
), game AS (
    SELECT cleared_level, hardcore_best FROM game_records gr WHERE gr.user_id = sqlc.arg(owner_id)
)
SELECT
    COALESCE((SELECT MAX(props) FROM logs WHERE metric = 'catches' AND max_value >= 2 * props), 0)::int AS qualified,
    COALESCE((SELECT MAX(props) FROM logs WHERE metric = 'catches' AND max_value >= props), 0)::int AS flashed,
    (EXISTS (SELECT 1 FROM logs WHERE is_multiplex))::boolean AS multiplex,
    (EXISTS (SELECT 1 FROM logs WHERE is_sync))::boolean AS sync,
    (EXISTS (SELECT 1 FROM library WHERE is_passing))::boolean AS passing,
    (SELECT COUNT(*) FROM library)::bigint AS library,
    (EXISTS (SELECT 1 FROM props WHERE prop = 'balls'))::boolean AS balls,
    (EXISTS (SELECT 1 FROM props WHERE prop = 'clubs'))::boolean AS clubs,
    (EXISTS (SELECT 1 FROM props WHERE prop = 'rings'))::boolean AS rings,
    (SELECT COUNT(*) FROM props)::bigint AS prop_kinds,
    (SELECT COUNT(*) FROM practice_session pin WHERE pin.user_id = sqlc.arg(owner_id) AND pin.deleted_at IS NULL
        AND pin.status <> 'planned' AND pin.latitude IS NOT NULL)::bigint AS map_pins,
    (EXISTS (SELECT 1 FROM practice_session plan WHERE plan.user_id = sqlc.arg(owner_id) AND plan.deleted_at IS NULL
        AND plan.scheduled_for IS NOT NULL))::boolean AS planned,
    (EXISTS (SELECT 1 FROM practice_template pt WHERE pt.user_id = sqlc.arg(owner_id) AND pt.deleted_at IS NULL))::boolean AS routine,
    (EXISTS (SELECT 1 FROM lists WHERE visibility = 'public'))::boolean AS public_list,
    (EXISTS (SELECT 1 FROM lists WHERE visibility = 'shared'))::boolean AS shared_list,
    (EXISTS (SELECT 1 FROM feedback f WHERE f.user_id = sqlc.arg(owner_id)))::boolean AS feedback,
    (EXISTS (SELECT 1 FROM profile WHERE public))::boolean AS public_profile,
    (EXISTS (SELECT 1 FROM profile WHERE picture_url <> '' OR picture_media_id IS NOT NULL))::boolean AS picture,
    (EXISTS (SELECT 1 FROM profile WHERE cardinality(links) > 0))::boolean AS link,
    COALESCE((SELECT cleared_level FROM game), 0)::int AS cleared_level,
    COALESCE((SELECT hardcore_best FROM game), 0)::int AS hardcore_best;

-- name: RecordGoals :many
-- The user's goals that ask for at least the best known elsewhere, on
-- tricks that are the plain pattern (as in ListPatternRecordsForTrick).
SELECT g.id FROM goal g
JOIN tricks t ON t.id = g.trick_id AND t.deleted_at IS NULL
JOIN pattern_record r ON r.siteswap_id = t.siteswap_id AND r.metric = g.metric
    AND r.prop = COALESCE(g.prop, t.prop, 'balls')
WHERE g.user_id = $1 AND g.deleted_at IS NULL AND g.stat = 'best' AND g.target >= r.best
  AND (t.name IS NULL OR EXISTS (
      SELECT 1 FROM trick_links l
      WHERE l.trick_id = t.id AND (l.is_public OR l.created_by = g.user_id) AND starts_with(l.url, 'https://www.juggling-records.com/pattern?')
  ))
GROUP BY g.id;
