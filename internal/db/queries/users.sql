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
