-- name: UpsertPushSubscription :one
-- A browser subscribing, or renewing its subscription on a visit. An
-- endpoint another account had (a shared computer, signed in to another
-- account since) moves to this one.
INSERT INTO push_subscription (id, user_id, endpoint, p256dh, auth, created_at, last_seen_at)
VALUES ($1, $2, $3, $4, $5, $6, $6)
ON CONFLICT (endpoint) DO UPDATE
    SET user_id = excluded.user_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        last_seen_at = excluded.last_seen_at
RETURNING *;

-- name: DeleteOwnPushSubscription :execrows
DELETE FROM push_subscription WHERE user_id = $1 AND endpoint = $2;

-- name: DeletePushSubscription :exec
-- A subscription the push service says is gone (404 or 410).
DELETE FROM push_subscription WHERE id = $1;

-- name: DeleteUserPushSubscriptions :exec
-- Logging out everywhere: no device of the user is reminded any more.
DELETE FROM push_subscription WHERE user_id = $1;

-- name: ListUserPushSubscriptions :many
SELECT * FROM push_subscription WHERE user_id = $1 ORDER BY created_at;

-- name: RemindersDue :many
-- The users to remind now: push reminders on, their local time in the
-- reminder hour or the one after (a sweep missed while the server was
-- down still sends), not reminded yet this local day, and a browser to
-- push to. With what the reminder would say: the tricks due, how many of
-- them became due since the last reminder, and whether they practised
-- today. Due as DueTricksForReview counts it.
SELECT s.user_id, s.practice_reminders,
    (SELECT COUNT(*) FROM trick_review r
        JOIN tricks t ON t.id = r.trick_id AND t.deleted_at IS NULL
        WHERE r.user_id = s.user_id AND NOT r.opted_out AND r.interval_days IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM trick_library l
            WHERE l.user_id = r.user_id AND l.trick_id = r.trick_id AND l.archived_at IS NOT NULL
          )
          AND r.due_at <= sqlc.arg(now)::timestamptz)::bigint AS due,
    (SELECT COUNT(*) FROM trick_review r
        JOIN tricks t ON t.id = r.trick_id AND t.deleted_at IS NULL
        WHERE r.user_id = s.user_id AND NOT r.opted_out AND r.interval_days IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM trick_library l
            WHERE l.user_id = r.user_id AND l.trick_id = r.trick_id AND l.archived_at IS NOT NULL
          )
          AND r.due_at <= sqlc.arg(now)::timestamptz
          AND (s.reminded_at IS NULL OR r.due_at > s.reminded_at))::bigint AS newly_due,
    EXISTS (
        SELECT 1 FROM practice_log l
        WHERE l.user_id = s.user_id AND l.deleted_at IS NULL
          AND l.performed_at >= (date_trunc('day', sqlc.arg(now)::timestamptz AT TIME ZONE s.time_zone) AT TIME ZONE s.time_zone)
    ) AS practiced_today
FROM user_settings s
JOIN users u ON u.id = s.user_id AND u.banned_at IS NULL
WHERE s.push_reminders
  AND extract(hour FROM sqlc.arg(now)::timestamptz AT TIME ZONE s.time_zone) - s.reminder_hour BETWEEN 0 AND 1
  AND (s.reminded_at IS NULL
       OR s.reminded_at < (date_trunc('day', sqlc.arg(now)::timestamptz AT TIME ZONE s.time_zone) AT TIME ZONE s.time_zone))
  AND EXISTS (SELECT 1 FROM push_subscription p WHERE p.user_id = s.user_id);

-- name: SetReminded :exec
UPDATE user_settings SET reminded_at = $2 WHERE user_id = $1;

-- name: ClaimAnnouncementsToPush :many
-- The announcements published since the last sweep and still live,
-- marked pushed in the same statement so none is pushed twice.
UPDATE announcement SET pushed_at = sqlc.arg(now)::timestamptz
WHERE pushed_at IS NULL
  AND publish_at <= sqlc.arg(now)::timestamptz
  AND (expires_at IS NULL OR expires_at > sqlc.arg(now)::timestamptz)
RETURNING *;

-- name: AnnouncementPushSubscriptions :many
-- Every browser whose user wants announcements pushed (the default).
SELECT p.*
FROM push_subscription p
JOIN users u ON u.id = p.user_id AND u.banned_at IS NULL
LEFT JOIN user_settings s ON s.user_id = p.user_id
WHERE COALESCE(s.push_announcements, true);

-- name: IsTimeZone :one
-- Whether Postgres knows the time zone: the sweep computes each user's
-- local day with it, and an unknown one would fail the whole sweep.
SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = sqlc.arg(name)::text);
