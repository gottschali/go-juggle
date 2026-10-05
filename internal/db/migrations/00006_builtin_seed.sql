-- +goose Up
-- One row per built-in data set the server loads at startup (the Library
-- of Juggling list, ...). checksum covers the embedded data the set was
-- last loaded from, so a boot with unchanged data skips the reload
-- instead of re-checking every row.
CREATE TABLE builtin_seed (
    name       text PRIMARY KEY,
    checksum   text NOT NULL,
    applied_at timestamptz NOT NULL
);

-- +goose Down
DROP TABLE builtin_seed;
