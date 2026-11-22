-- name: AdminUserCounts :one
-- Accounts (the system account aside) and how many are banned or were
-- active within the last day, week, and month. Guests (no email yet) are
-- among them; they are counted again on their own: how many there are and
-- how many of them were active in each period.
SELECT
    COUNT(*)::bigint AS total,
    COUNT(*) FILTER (WHERE banned_at IS NOT NULL)::bigint AS banned,
    COUNT(*) FILTER (WHERE last_seen_at >= now() - interval '1 day')::bigint AS active_day,
    COUNT(*) FILTER (WHERE last_seen_at >= now() - interval '7 days')::bigint AS active_week,
    COUNT(*) FILTER (WHERE last_seen_at >= now() - interval '30 days')::bigint AS active_month,
    COUNT(*) FILTER (WHERE is_guest)::bigint AS guests,
    COUNT(*) FILTER (WHERE is_guest AND last_seen_at >= now() - interval '1 day')::bigint AS guests_active_day,
    COUNT(*) FILTER (WHERE is_guest AND last_seen_at >= now() - interval '7 days')::bigint AS guests_active_week,
    COUNT(*) FILTER (WHERE is_guest AND last_seen_at >= now() - interval '30 days')::bigint AS guests_active_month,
    COUNT(*) FILTER (WHERE created_at >= now() - interval '7 days')::bigint AS new_week,
    COUNT(*) FILTER (WHERE s.news_emails AND banned_at IS NULL)::bigint AS news_emails
FROM users
LEFT JOIN user_settings s ON s.user_id = users.id
WHERE NOT is_system;

-- name: AdminSignupsPerWeek :many
-- Sign-ups per week (weeks start on Monday) since a time, oldest first;
-- weeks without any are left out.
SELECT date_trunc('week', created_at)::timestamptz AS week, COUNT(*)::bigint AS signups
FROM users
WHERE NOT is_system AND created_at >= sqlc.arg(since)
GROUP BY 1
ORDER BY 1;

-- name: AdminListUsers :many
-- Every account but the system one, newest first, matching a search on
-- email or username, with how much each has logged.
SELECT
    u.id, u.email, u.username, u.role, u.created_at, u.last_seen_at, u.banned_at,
    (SELECT COUNT(*) FROM tricks t WHERE t.owner_id = u.id AND t.deleted_at IS NULL)::bigint AS tricks,
    (SELECT COUNT(*) FROM practice_log l WHERE l.user_id = u.id AND l.deleted_at IS NULL)::bigint AS logs
FROM users u
WHERE NOT u.is_system
  AND (sqlc.arg(search)::text = '' OR u.email ILIKE '%' || sqlc.arg(search) || '%' OR u.username ILIKE '%' || sqlc.arg(search) || '%')
ORDER BY u.created_at DESC
LIMIT sqlc.arg(row_limit);

-- name: SetUserBanned :one
UPDATE users SET banned_at = $2, updated_at = now() WHERE id = $1 AND NOT is_system RETURNING *;

-- name: DeleteUserSessions :exec
DELETE FROM sessions WHERE user_id = $1;
