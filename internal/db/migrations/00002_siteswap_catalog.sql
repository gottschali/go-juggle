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
    is_passing   boolean NOT NULL,
    -- Most props one hand throws at once: 1 without multiplex throws.
    multiplex    int NOT NULL,
    jugglers     int NOT NULL,
    -- The distinct throw heights, ascending.
    heights      int[] NOT NULL,
    -- The orbit each prop travels, one notation per prop (531: 51, 3, 51);
    -- empty where the library doesn't split a pattern into orbits.
    orbits       text[] NOT NULL,
    -- The library's whole analysis (siteswap.Siteswap as JSON), for the
    -- facts that have no column of their own. One row per notation, shared
    -- by every trick that uses it, so it can afford to be generous.
    info         jsonb NOT NULL,
    -- service.SiteswapAnalysisVersion when the row was analysed; the
    -- server re-analyses older rows at startup.
    analysis_version int NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE siteswaps;
