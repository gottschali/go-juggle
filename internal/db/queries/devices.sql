-- name: CreateDevicePairing :exec
INSERT INTO device_pairing (device_code_hash, user_code, name, expires_at)
VALUES ($1, $2, $3, $4);

-- name: GetDevicePairing :one
-- A pairing that still waits for somebody to allow it.
SELECT * FROM device_pairing
WHERE user_code = $1 AND user_id IS NULL AND NOT refused AND expires_at > now();

-- name: AnswerDevicePairing :execrows
UPDATE device_pairing SET user_id = sqlc.narg(user_id), refused = sqlc.arg(refused)
WHERE user_code = sqlc.arg(user_code) AND user_id IS NULL AND NOT refused AND expires_at > now();

-- name: LockDevicePairing :one
SELECT * FROM device_pairing WHERE device_code_hash = $1 AND expires_at > now() FOR UPDATE;

-- name: DeleteDevicePairing :exec
DELETE FROM device_pairing WHERE device_code_hash = $1;

-- name: DeleteExpiredDevicePairings :exec
DELETE FROM device_pairing WHERE expires_at <= now();

-- name: CreateDevice :one
INSERT INTO device (id, user_id, name, token_hash) VALUES ($1, $2, $3, $4)
RETURNING *;

-- name: ListDevices :many
SELECT * FROM device WHERE user_id = $1 ORDER BY created_at;

-- name: UseDevice :one
-- The device a token belongs to, noting that it was used.
UPDATE device SET last_used_at = now() WHERE token_hash = $1
RETURNING *;

-- name: DeleteDevice :execrows
DELETE FROM device WHERE id = $1 AND user_id = $2;

-- name: DeleteUserDevices :exec
DELETE FROM device WHERE user_id = $1;

-- name: DeleteUserDevicePairings :exec
DELETE FROM device_pairing WHERE user_id = $1;
