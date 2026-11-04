-- +goose Up
-- A guest is a user made on someone's first write, with no email and no
-- password, signed in by the session cookie alone (ADR 0004). Making an
-- account sets an email, username and password on the same row.
ALTER TABLE users ADD COLUMN is_guest boolean NOT NULL DEFAULT false;
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ADD CONSTRAINT users_email_or_guest CHECK (is_guest OR email IS NOT NULL);
-- The cleanup job finds guests unused for a long time.
CREATE INDEX users_guest_last_seen_idx ON users (last_seen_at) WHERE is_guest;

-- +goose Down
DROP INDEX users_guest_last_seen_idx;
ALTER TABLE users DROP CONSTRAINT users_email_or_guest;
DELETE FROM users WHERE is_guest;
ALTER TABLE users ALTER COLUMN email SET NOT NULL;
ALTER TABLE users DROP COLUMN is_guest;
