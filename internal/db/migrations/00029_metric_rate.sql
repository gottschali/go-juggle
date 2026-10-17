-- +goose Up
-- Time and catches as two readings of one run (#203, docs/adr/0003): a
-- pattern's catches-per-minute rate converts between them. The default
-- rate is computed from the pattern (pkg/siteswap/rate.go) and needs no
-- storage; what does need storing is the two ways a user can do better
-- than the default.

-- The first way: entering one run as both. A catches log and a duration
-- log that share a run_id are the same attempt measured twice, so their
-- ratio is the user's own rate for that trick. NULL (the common case) is
-- a log that measures one thing only.
--
-- Deliberately not a second value column on practice_log: a log row is
-- one tuple of one metric (#87's hybrid grain), stats fold the metrics
-- separately, and a run entered as both has to delete and edit as two
-- independent readings.
ALTER TABLE practice_log
    ADD COLUMN run_id uuid;

-- A run is measured at most once per metric. Partial, like every index
-- on this soft-deleted table: re-entering a deleted reading is allowed.
CREATE UNIQUE INDEX practice_log_run_metric_idx ON practice_log (run_id, metric) WHERE run_id IS NOT NULL AND deleted_at IS NULL;

-- The second way: a rate the user sets by hand, for the expert who knows
-- their own tempo (or wants the figure a records site uses). Personal
-- state per (user, trick), like trick_review: a built-in trick is not
-- the setter's to edit, and two users of the same trick juggle it at
-- their own speeds. Hard-deleted -- clearing an override carries no
-- history worth keeping.
CREATE TABLE trick_rate (
    user_id            uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    trick_id           uuid NOT NULL REFERENCES tricks (id) ON DELETE CASCADE,
    catches_per_minute numeric NOT NULL,
    created_at         timestamptz NOT NULL,
    updated_at         timestamptz NOT NULL,
    PRIMARY KEY (user_id, trick_id),
    -- Ten catches a minute is slower than any pattern runs, 1200 is
    -- faster than hands go: outside that the number is a typo.
    CONSTRAINT trick_rate_plausible CHECK (catches_per_minute >= 10 AND catches_per_minute <= 1200)
);

CREATE INDEX trick_rate_trick_id_idx ON trick_rate (trick_id);

-- +goose Down
DROP TABLE trick_rate;
DROP INDEX practice_log_run_metric_idx;
ALTER TABLE practice_log DROP COLUMN run_id;
