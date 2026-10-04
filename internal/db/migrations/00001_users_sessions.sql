-- +goose Up
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TABLE users (
    id            uuid PRIMARY KEY,
    email         citext NOT NULL UNIQUE,
    -- bcrypt hash. NULL means the account can't log in with a password:
    -- the seeded system account that owns the built-in lists, or a user
    -- created through the deprecated dev-login flow.
    password_hash text,
    -- The seeded account that owns the built-in lists. It has no password,
    -- so nobody can log in as it, and the API labels its public lists as
    -- built-in rather than exposing an owner.
    is_system     boolean NOT NULL DEFAULT false,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
    id         uuid PRIMARY KEY,
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash bytea NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX sessions_user_id_idx ON sessions (user_id);
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);

-- +goose Down
DROP TABLE sessions;
DROP TABLE users;
-- citext is left in place: another schema/extension in the same database
-- may depend on it, and CREATE EXTENSION IF NOT EXISTS makes reapplying
-- this migration safe either way.
