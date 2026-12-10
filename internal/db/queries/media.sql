-- name: RegisterMediaObject :exec
INSERT INTO media_object (object_key) VALUES ($1) ON CONFLICT DO NOTHING;

-- name: LockMediaObject :one
SELECT object_key FROM media_object WHERE object_key = $1 FOR UPDATE;

-- name: MediaObjectHasLiveReferences :one
SELECT EXISTS (SELECT 1 FROM media WHERE object_key = $1 AND deleted_at IS NULL);

-- name: LockMediaOwner :one
SELECT id FROM users WHERE id = $1 FOR UPDATE;

-- name: GetOwnedMedia :one
SELECT sqlc.embed(m) FROM media m WHERE m.id = $1 AND m.owner_id = $2 AND m.deleted_at IS NULL;

-- name: MediaUsage :one
SELECT count(*) AS items, COALESCE(sum(bytes), 0)::bigint AS total
FROM media WHERE owner_id = $1 AND deleted_at IS NULL;

-- name: InsertMedia :exec
INSERT INTO media (id, owner_id, purpose, object_key, content_type, width, height, bytes)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8);

-- name: GetReadableMedia :one
SELECT sqlc.embed(m), (p.public AND NOT u.is_guest AND NOT u.is_system)::boolean AS public
FROM media m JOIN user_profile p ON p.picture_media_id = m.id AND p.user_id = m.owner_id
JOIN users u ON u.id = p.user_id
WHERE m.id = $1 AND m.purpose = 'profile_picture' AND m.deleted_at IS NULL
  AND ((p.public AND NOT u.is_guest AND NOT u.is_system) OR p.user_id = sqlc.narg(viewer_id)::uuid);

-- name: ExpireUnattachedMedia :exec
UPDATE media SET deleted_at = clock_timestamp()
WHERE id IN (
    SELECT pending.id FROM media pending WHERE pending.attached_at IS NULL AND pending.deleted_at IS NULL AND pending.created_at <= $1
    ORDER BY pending.created_at, pending.id LIMIT 100 FOR UPDATE SKIP LOCKED
);

-- name: ExpiredMediaObjects :many
SELECT object_key FROM media_object o
WHERE unreferenced_since <= $1
  AND NOT EXISTS (SELECT 1 FROM media WHERE object_key = o.object_key AND deleted_at IS NULL)
ORDER BY unreferenced_since, object_key LIMIT 100;

-- name: LockExpiredMediaObject :one
SELECT object_key FROM media_object WHERE object_key = $1 AND unreferenced_since <= $2 FOR UPDATE;

-- name: RemoveMediaObject :exec
DELETE FROM media_object WHERE object_key = $1;
