-- name: CreateAnnouncement :one
INSERT INTO announcement (id, title, body, link, publish_at, expires_at, created_by, created_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
RETURNING *;

-- name: AdminListAnnouncements :many
-- Every announcement, the latest to publish first, with its author and
-- how many readers have dismissed it.
SELECT a.id, a.title, a.body, a.link, a.publish_at, a.expires_at, a.created_at,
    u.username AS author,
    (SELECT COUNT(*) FROM announcement_dismissal d WHERE d.announcement_id = a.id)::bigint AS dismissals
FROM announcement a
LEFT JOIN users u ON u.id = a.created_by
ORDER BY a.publish_at DESC
LIMIT sqlc.arg(row_limit);

-- name: DeleteAnnouncement :execrows
DELETE FROM announcement WHERE id = $1;

-- name: ListLiveAnnouncements :many
-- The announcements published by now and not yet expired, newest first,
-- leaving out those the user dismissed (none for a visitor: a null user).
SELECT a.*
FROM announcement a
WHERE a.publish_at <= sqlc.arg(now)
  AND (a.expires_at IS NULL OR a.expires_at > sqlc.arg(now))
  AND NOT EXISTS (
      SELECT 1 FROM announcement_dismissal d
      WHERE d.announcement_id = a.id AND d.user_id = sqlc.narg(user_id)
  )
ORDER BY a.publish_at DESC
LIMIT 20;

-- name: DismissAnnouncement :exec
-- Dismissing one already dismissed, or gone, is not an error: either way
-- the reader no longer sees it.
INSERT INTO announcement_dismissal (user_id, announcement_id, dismissed_at)
SELECT sqlc.arg(user_id), a.id, sqlc.arg(dismissed_at)
FROM announcement a
WHERE a.id = sqlc.arg(announcement_id)
ON CONFLICT (user_id, announcement_id) DO NOTHING;
