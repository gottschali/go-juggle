-- +goose Up
-- A public handle, unique case-insensitively (citext), 4 to 20 letters,
-- digits, dots, dashes, or underscores. The email stays the login and is
-- never shown to others.
ALTER TABLE users ADD COLUMN username citext;

-- Existing accounts get the part of their email before the @, cut down to
-- the allowed characters and length (padded with zeros if too short), and
-- numbered from the second account wanting the same name.
WITH base AS (
    SELECT id, created_at,
           left(regexp_replace(split_part(email::text, '@', 1), '[^A-Za-z0-9_.-]', '', 'g'), 16) AS local
    FROM users
), padded AS (
    -- rpad also truncates, so only pad what is too short.
    SELECT id, created_at, CASE WHEN length(local) < 4 THEN rpad(local, 4, '0') ELSE local END AS name
    FROM base
), numbered AS (
    SELECT id, name, row_number() OVER (PARTITION BY lower(name) ORDER BY created_at, id) AS n
    FROM padded
)
UPDATE users u
SET username = CASE WHEN numbered.n = 1 THEN numbered.name ELSE numbered.name || numbered.n END
FROM numbered
WHERE numbered.id = u.id;

ALTER TABLE users ALTER COLUMN username SET NOT NULL;
ALTER TABLE users ADD CONSTRAINT users_username_format CHECK (username ~ '^[A-Za-z0-9_.-]{4,20}$');
CREATE UNIQUE INDEX users_username_unique_idx ON users (username);

-- +goose Down
DROP INDEX users_username_unique_idx;
ALTER TABLE users DROP COLUMN username;
