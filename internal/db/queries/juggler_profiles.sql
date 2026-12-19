-- name: GetUserProfile :one
SELECT * FROM user_profile WHERE user_id = $1;

-- name: GetPublicProfile :one
-- The system account's profile is Go Juggle's own, the built-in lists' owner.
SELECT sqlc.embed(p), u.username, u.is_system
FROM user_profile p JOIN users u ON u.id = p.user_id
WHERE u.username = $1 AND p.public AND NOT u.is_guest;

-- name: PutUserProfile :one
-- Props left out (NULL) keep the juggler's props: an older client's form
-- doesn't send them.
INSERT INTO user_profile (
    user_id, bio, picture_url, signature_trick_id, current_projects, links,
    share_map, auto_location, show_badges, picture_media_id, props
) VALUES (
    sqlc.arg(user_id), sqlc.arg(bio), sqlc.arg(picture_url), sqlc.arg(signature_trick_id),
    sqlc.arg(current_projects), sqlc.arg(links), sqlc.arg(share_map), sqlc.arg(auto_location),
    sqlc.arg(show_badges), sqlc.arg(picture_media_id), COALESCE(sqlc.narg(props)::text[], '{}')
)
ON CONFLICT (user_id) DO UPDATE SET
    bio = EXCLUDED.bio, picture_url = EXCLUDED.picture_url,
    signature_trick_id = EXCLUDED.signature_trick_id, current_projects = EXCLUDED.current_projects,
    links = EXCLUDED.links, share_map = EXCLUDED.share_map,
    auto_location = EXCLUDED.auto_location, show_badges = EXCLUDED.show_badges, picture_media_id = EXCLUDED.picture_media_id,
    props = CASE WHEN sqlc.narg(props)::text[] IS NULL THEN user_profile.props ELSE EXCLUDED.props END
RETURNING *;

-- name: SetProfileVisibility :one
INSERT INTO user_profile (user_id, public)
VALUES ($1, $2)
ON CONFLICT (user_id) DO UPDATE SET public = EXCLUDED.public
RETURNING *;

-- name: SetSessionCoordinates :one
UPDATE practice_session
SET latitude = sqlc.narg(latitude), longitude = sqlc.narg(longitude),
    pin_set_manually = pin_set_manually OR NOT sqlc.arg(automatic)::boolean,
    updated_at = now(), updated_by = sqlc.arg(user_id)
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id) AND deleted_at IS NULL
    AND status <> 'planned'
    AND (NOT sqlc.arg(automatic)::boolean OR (
        NOT pin_set_manually AND latitude IS NULL AND status = 'active'
        AND EXISTS (
            SELECT 1 FROM user_profile p
            WHERE p.user_id = sqlc.arg(user_id) AND p.auto_location
            FOR SHARE
        )
    ))
RETURNING *;

-- name: UserSessionCoordinates :many
SELECT id, latitude::float8, longitude::float8, started_at, note, map_tag, link_url
FROM practice_session
WHERE user_id = $1 AND deleted_at IS NULL AND status <> 'planned' AND latitude IS NOT NULL
ORDER BY started_at DESC, id;

-- name: PublicSessionCoordinates :many
-- A fixed grid roughly 1 km high. Publish each cell only once and omit
-- session IDs, dates, free-text names, and exact coordinates.
SELECT DISTINCT ROUND(latitude::numeric, 2)::float8 AS latitude,
                ROUND(longitude::numeric, 2)::float8 AS longitude
FROM practice_session
WHERE user_id = $1 AND deleted_at IS NULL AND status <> 'planned' AND latitude IS NOT NULL
ORDER BY latitude, longitude;

-- name: EarnBadges :exec
INSERT INTO earned_badge (user_id, badge)
SELECT sqlc.arg(user_id), unnest(sqlc.arg(badges)::text[])
ON CONFLICT (user_id, badge) DO NOTHING;

-- name: UserBadges :many
SELECT badge, earned_at FROM earned_badge WHERE user_id = $1 ORDER BY earned_at, badge;

-- name: BadgeCounts :many
SELECT b.badge, COUNT(*)::bigint AS holders
FROM earned_badge b
JOIN users u ON u.id = b.user_id
LEFT JOIN user_profile p ON p.user_id = u.id
WHERE NOT u.is_system AND NOT u.is_guest AND COALESCE(p.show_badges, true)
GROUP BY b.badge;

-- name: BadgePopulation :one
SELECT COUNT(*)::bigint FROM users u LEFT JOIN user_profile p ON p.user_id = u.id
WHERE NOT u.is_system AND NOT u.is_guest AND COALESCE(p.show_badges, true);

-- name: PendingBadgeRecalculations :many
SELECT user_id, revision FROM badge_recalculation ORDER BY revision LIMIT 100;

-- name: CompleteBadgeRecalculation :exec
DELETE FROM badge_recalculation WHERE user_id = $1 AND revision = $2;

-- name: BadgeRecalculationPending :one
SELECT EXISTS (SELECT 1 FROM badge_recalculation WHERE user_id = $1);

-- name: DeferBadgeRecalculation :exec
UPDATE badge_recalculation SET revision = DEFAULT WHERE user_id = $1 AND revision = $2;

-- name: PendingBadgeAnnouncements :many
SELECT b.badge
FROM earned_badge b
LEFT JOIN user_profile p ON p.user_id = b.user_id
WHERE b.user_id = $1 AND b.announced_at IS NULL AND COALESCE(p.show_badges, true)
ORDER BY b.earned_at, b.badge;

-- name: ClaimBadgeAnnouncements :many
UPDATE earned_badge b SET announced_at = now()
WHERE b.user_id = sqlc.arg(user_id) AND b.announced_at IS NULL
    AND b.badge = ANY(sqlc.arg(badges)::text[])
    AND COALESCE((SELECT p.show_badges FROM user_profile p WHERE p.user_id = b.user_id), true)
RETURNING b.badge;
