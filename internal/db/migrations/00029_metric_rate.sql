-- +goose Up
-- Time and catches as two readings of one run (#203, docs/adr/0003): a
-- pattern's catches-per-minute rate converts between them. The default
-- rate is computed from the pattern (pkg/siteswap/rate.go) and needs no
-- storage; what does need storing is the two ways a user can do better
-- than the default.

-- The first way: entering one run as both. A catches log may carry the
-- time the run took, and the ratio of the two is the user's own rate for
-- that trick. NULL (the common case) is a log that measures one thing.
--
-- One row, not a catches log and a duration log tied together: a run is
-- one thing to edit and delete, and a total over both metrics must not
-- count it twice. Only on a catches log, so there is one place the pair
-- lives; a summary's is the time of all its attempts together.
ALTER TABLE practice_log
    ADD COLUMN duration_seconds numeric,
    ADD CONSTRAINT practice_log_duration_on_catches
        CHECK (duration_seconds IS NULL OR (metric = 'catches' AND duration_seconds > 0));

-- Every log as the readings it holds, one row per metric: a run logged
-- both ways is a catches reading and a duration reading. What the stats,
-- goals and criteria fold, so a timed catches log counts towards a
-- duration record as if it had been logged as one. A summary's time is
-- its total only; its best and worst single attempt are unknown.
--
-- alone marks a reading whose log measures nothing else. A goal in one
-- metric estimates from the other metric's readings that are alone: a
-- run measured both ways is already in its own metric, and converting
-- its other reading too would count it twice.
CREATE VIEW practice_reading AS
SELECT id, user_id, session_id, trick_id, metric, grain, attempts,
       sum_value, max_value, min_value, performed_at, side, deleted_at,
       duration_seconds IS NULL AS alone
FROM practice_log
UNION ALL
SELECT id, user_id, session_id, trick_id, 'duration'::metric, grain, attempts,
       duration_seconds,
       CASE WHEN grain = 'observation' THEN duration_seconds END,
       CASE WHEN grain = 'observation' THEN duration_seconds END,
       performed_at, side, deleted_at, false
FROM practice_log
WHERE duration_seconds IS NOT NULL;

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
DROP VIEW practice_reading;
ALTER TABLE practice_log DROP COLUMN duration_seconds;
