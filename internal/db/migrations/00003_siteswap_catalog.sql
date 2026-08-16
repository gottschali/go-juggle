-- +goose Up
-- Global catalog: siteswap notation and the properties computed upstream
-- (validity, avg(throws) = num_props) by the siteswap library. No owner, no
-- soft-delete: multiple users can reference the same pattern, and a pattern
-- doesn't stop existing just because nobody currently has a trick for it.
CREATE TABLE siteswaps (
    id           uuid PRIMARY KEY,
    notation     text NOT NULL UNIQUE,
    num_props    int NOT NULL,
    period       int NOT NULL,
    max_throw    int NOT NULL,
    is_excited   boolean NOT NULL,
    is_prime     boolean NOT NULL,
    is_multiplex boolean NOT NULL,
    is_sync      boolean NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE orbits (
    id          uuid PRIMARY KEY,
    siteswap_id uuid NOT NULL REFERENCES siteswaps (id) ON DELETE CASCADE,
    notation    text NOT NULL,
    num_props   int NOT NULL,
    UNIQUE (siteswap_id, notation)
);

CREATE INDEX orbits_siteswap_id_idx ON orbits (siteswap_id);

-- +goose Down
DROP TABLE orbits;
DROP TABLE siteswaps;
