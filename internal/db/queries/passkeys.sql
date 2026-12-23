-- name: CreatePasskey :one
INSERT INTO passkeys (id, user_id, credential_id, credential, name, created_at)
VALUES ($1, $2, $3, $4, $5, now())
RETURNING id, user_id, credential_id, credential, name, created_at, last_used_at;

-- name: ListUserPasskeys :many
SELECT id, user_id, credential_id, credential, name, created_at, last_used_at
FROM passkeys WHERE user_id = $1
ORDER BY created_at;

-- name: GetPasskeyByCredentialID :one
SELECT id, user_id, credential_id, credential, name, created_at, last_used_at
FROM passkeys WHERE credential_id = $1;

-- name: RecordPasskeyUse :exec
-- A sign-in with the passkey: its sign count and backup state as the
-- authenticator now reports them.
UPDATE passkeys SET credential = $2, last_used_at = now() WHERE id = $1;

-- name: RenamePasskey :one
UPDATE passkeys SET name = $3 WHERE id = $1 AND user_id = $2
RETURNING id, user_id, credential_id, credential, name, created_at, last_used_at;

-- name: DeletePasskey :execrows
-- Only while the account keeps a way to sign in: a password or another
-- passkey.
DELETE FROM passkeys p
WHERE p.id = $1 AND p.user_id = $2
  AND (EXISTS (SELECT 1 FROM users u WHERE u.id = p.user_id AND u.password_hash IS NOT NULL)
       OR EXISTS (SELECT 1 FROM passkeys o WHERE o.user_id = p.user_id AND o.id <> p.id));

-- name: PasskeyExists :one
SELECT EXISTS (SELECT 1 FROM passkeys WHERE id = $1 AND user_id = $2)::boolean AS found;

-- name: CreateWebauthnCeremony :exec
INSERT INTO webauthn_ceremonies (id, origin, session, user_id, signup, expires_at)
VALUES ($1, $2, $3, $4, $5, $6);

-- name: TakeWebauthnCeremony :one
-- A ceremony is answered once: taking it removes it.
DELETE FROM webauthn_ceremonies WHERE id = $1 AND expires_at > now()
RETURNING id, origin, session, user_id, signup, expires_at;

-- name: DeleteExpiredWebauthnCeremonies :exec
DELETE FROM webauthn_ceremonies WHERE expires_at <= now();
