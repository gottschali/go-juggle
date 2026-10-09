-- +goose Up
-- Fun facts about a siteswap, shown on its Info page: 1115 is the postal
-- code of Vullierens, Bachtel is 1115 m high. Written by admins, or loaded
-- from the built-in data (internal/builtin). Public to read.
CREATE TABLE siteswap_trivia (
    id           uuid PRIMARY KEY,
    -- The pattern as the fact has it: a postal code reads 1115, not 5111.
    notation     text NOT NULL,
    -- The canonical rotation of notation (service.TriviaPattern). Lookups
    -- go by it, so every rotation's Info page shows the fact.
    pattern      text NOT NULL,
    title        text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
    description  text CHECK (length(description) <= 2000),
    -- An https:// link, or a path within the app (/apps/plz).
    link_url     text,
    -- A picture the app serves itself (flags/towns/1115.png), never a
    -- third-party URL: no tracking, nothing to inject.
    image_path   text,
    -- Who to credit for the picture, and where its original is.
    image_credit text,
    image_source text,
    -- Identifies a built-in fact in the embedded data (plz:1115); NULL for
    -- an admin's. Built-in facts are changed in the data, not the API.
    builtin_key  text UNIQUE,
    created_at   timestamptz NOT NULL,
    created_by   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    updated_at   timestamptz NOT NULL,
    updated_by   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX siteswap_trivia_pattern_idx ON siteswap_trivia (pattern);

-- +goose Down
DROP TABLE siteswap_trivia;
