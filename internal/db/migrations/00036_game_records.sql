-- +goose Up
-- The best a user has done in the Siteswap Game, so a record follows them to
-- another device. One row per user who set one; a missing row means no
-- records. Records only ever go up.
CREATE TABLE game_records (
    user_id       uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    -- The highest level cleared (0 for none).
    cleared_level integer NOT NULL DEFAULT 0 CHECK (cleared_level >= 0),
    -- The most levels cleared in a row in one hardcore run.
    hardcore_best integer NOT NULL DEFAULT 0 CHECK (hardcore_best >= 0),
    updated_at    timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE game_records;
