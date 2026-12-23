-- name: CreateUser :one
INSERT INTO users (id, email, username, password_hash, is_system, created_at, updated_at)
VALUES ($1, $2, $3, $4, $5, now(), now())
RETURNING *;

-- name: UsernameTaken :one
SELECT EXISTS (SELECT 1 FROM users WHERE username = $1)::boolean AS taken;

-- name: GetUserByID :one
SELECT * FROM users WHERE id = $1;

-- name: GetUserByEmail :one
SELECT * FROM users WHERE email = $1;

-- name: SetUserPassword :exec
UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1;

-- name: DeleteUser :exec
DELETE FROM users WHERE id = $1;

-- name: TouchUserLastSeen :exec
-- Records that the user is active, at most once an hour.
UPDATE users SET last_seen_at = now()
WHERE id = $1 AND (last_seen_at IS NULL OR last_seen_at < now() - interval '1 hour');

-- name: SetUserRoleByEmail :one
UPDATE users SET role = $2, updated_at = now() WHERE email = $1 RETURNING *;

-- name: CreateGuestUser :one
-- A guest: no email, no password. last_seen_at starts now, so a guest that
-- never comes back is cleaned up from the day it was made.
INSERT INTO users (id, email, username, password_hash, is_system, is_guest, last_seen_at, created_at, updated_at)
VALUES ($1, NULL, $2, NULL, false, true, now(), now(), now())
RETURNING *;

-- name: UpgradeGuest :one
-- Makes a guest an account: nothing it owns moves.
UPDATE users
SET email = $2, username = $3, password_hash = $4, is_guest = false, updated_at = now()
WHERE id = $1 AND is_guest
RETURNING *;

-- name: DeleteInactiveGuests :execrows
-- Guests nobody came back to: the cookie is their only key, so one unused
-- for this long is out of reach. Everything they own goes with them.
DELETE FROM users
WHERE is_guest AND COALESCE(last_seen_at, created_at) < $1;

-- name: DeleteGuest :execrows
-- Only a guest: an account is never deleted through the guest flows.
DELETE FROM users WHERE id = $1 AND is_guest;

-- name: SetSystemUsername :exec
-- The app's own account goes by the name its profile is found under.
UPDATE users SET username = $2, updated_at = now() WHERE id = $1 AND is_system;

-- name: TransferBuiltinList :exec
-- Hands a built-in list and the named tricks on it from one of the app's
-- accounts to another, keeping their ids, so links, saves and copies hold.
WITH moved AS (
    UPDATE trick_lists l SET user_id = sqlc.arg(to_user), updated_at = now(), updated_by = sqlc.arg(to_user)
    FROM users f
    WHERE l.id = sqlc.arg(list_id) AND l.user_id = sqlc.arg(from_user) AND f.id = l.user_id AND f.is_system
    RETURNING l.id
)
UPDATE tricks t SET owner_id = sqlc.arg(to_user), updated_at = now(), updated_by = sqlc.arg(to_user)
WHERE t.owner_id = sqlc.arg(from_user) AND t.name IS NOT NULL AND t.visibility = 'private'
  AND t.id IN (SELECT i.trick_id FROM trick_list_items i JOIN moved m ON m.id = i.trick_list_id);

-- name: LockUser :one
-- Holds the user's row until the transaction ends, so checks of what the
-- account has (its media quota, its ways to sign in) and the change they
-- allow happen one request at a time.
SELECT id FROM users WHERE id = $1 FOR UPDATE;
