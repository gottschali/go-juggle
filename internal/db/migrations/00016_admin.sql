-- +goose Up
-- admin: may see the admin panel (user statistics) and act on accounts.
-- Granted by hand (cmd/admin), never through the API.
CREATE TYPE user_role AS ENUM ('user', 'admin');
ALTER TABLE users ADD COLUMN role user_role NOT NULL DEFAULT 'user';

-- A banned account can't log in and its sessions are gone, but its data
-- stays, so a ban can be lifted. Set and cleared by an admin.
ALTER TABLE users ADD COLUMN banned_at timestamptz;

-- When the account last used the app (a request with its session), to
-- count active users. Updated at most hourly, not on every request.
ALTER TABLE users ADD COLUMN last_seen_at timestamptz;
CREATE INDEX users_last_seen_at_idx ON users (last_seen_at);

-- +goose Down
DROP INDEX users_last_seen_at_idx;
ALTER TABLE users DROP COLUMN last_seen_at;
ALTER TABLE users DROP COLUMN banned_at;
ALTER TABLE users DROP COLUMN role;
DROP TYPE user_role;
