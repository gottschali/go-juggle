-- +goose Up
-- The siteswap library's whole analysis on each catalog row, for filtering
-- tricks by what their pattern is like. One row per notation, shared by
-- every trick that uses it, so it can afford to be generous.
ALTER TABLE siteswaps
    ADD COLUMN is_passing boolean NOT NULL DEFAULT false,
    -- Most props one hand throws at once: 1 without multiplex throws.
    ADD COLUMN multiplex int NOT NULL DEFAULT 1,
    ADD COLUMN jugglers int NOT NULL DEFAULT 1,
    -- The distinct throw heights, ascending.
    ADD COLUMN heights int[] NOT NULL DEFAULT '{}',
    -- The orbit each prop travels, one notation per prop (531: 51, 3, 51);
    -- empty where the library doesn't split a pattern into orbits.
    ADD COLUMN orbits text[] NOT NULL DEFAULT '{}',
    -- siteswap.Siteswap as JSON, for the facts without a column of their own.
    ADD COLUMN info jsonb NOT NULL DEFAULT '{}',
    -- service.SiteswapAnalysisVersion when the row was analysed. The server
    -- re-analyses older rows at startup, so the rows that exist before this
    -- migration (version 0) get their analysis on the next boot.
    ADD COLUMN analysis_version int NOT NULL DEFAULT 0;

-- Constraints for training (#147): the trick filters a session's
-- suggestions keep to (props, difficulty, tags, and the pattern filters of
-- the trick library), as service.TrickConstraints JSON. NULL constrains
-- nothing. A template carries its own, copied into the plans it stamps.
ALTER TABLE practice_session ADD COLUMN constraints jsonb;
ALTER TABLE practice_template ADD COLUMN constraints jsonb;

-- +goose Down
ALTER TABLE practice_template DROP COLUMN constraints;
ALTER TABLE practice_session DROP COLUMN constraints;
ALTER TABLE siteswaps
    DROP COLUMN is_passing,
    DROP COLUMN multiplex,
    DROP COLUMN jugglers,
    DROP COLUMN heights,
    DROP COLUMN orbits,
    DROP COLUMN info,
    DROP COLUMN analysis_version;
