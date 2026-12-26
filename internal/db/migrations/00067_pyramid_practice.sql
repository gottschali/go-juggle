-- +goose Up
-- Pyramid practice (#556): a trick entry can be practised as a pyramid,
-- many short runs at the base, fewer longer ones above, one long run at
-- the top. The practice log stays the record of catches; a run adds what
-- the log cannot hold.

-- The entry's pyramid, if it has one: the expert settings chosen for it
-- (start share, improvement, target accuracy, rounding, strict drops),
-- each left out when it takes its default. NULL is no pyramid. The props
-- and the best are read from the trick and its logs when a run starts,
-- so they are not stored here.
ALTER TABLE plan_item ADD COLUMN pyramid jsonb;

-- One pyramid practised, from its first attempt to its top row. A run
-- belongs to the session it was practised in; its entry may have moved on
-- to another plan since (Up next), which is why both are kept. The trick is
-- the entry's.
CREATE TABLE pyramid_run (
    id           uuid PRIMARY KEY,
    user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    session_id   uuid NOT NULL REFERENCES practice_session (id) ON DELETE CASCADE,
    plan_item_id uuid NOT NULL REFERENCES plan_item (id) ON DELETE CASCADE,
    -- The rows as laid out when the run started, base first:
    -- [{"catches": 5, "reps": 10}, ...]. The coach may lower the rows
    -- not yet started, which is the only change they see.
    rows         jsonb NOT NULL,
    -- A drop restarts the row rather than counting as a missed rep.
    strict       boolean NOT NULL,
    -- Every attempt per row, made or dropped: [{"attempts": [true, false]}].
    -- A drop has no catch count, so it is not a practice log (a 0 would
    -- pull down the mean and say nothing true); this is where drops live,
    -- for the accuracy the coach reads, now and across sessions.
    result       jsonb NOT NULL DEFAULT '[]',
    completed_at timestamptz,
    created_at   timestamptz NOT NULL,
    updated_at   timestamptz NOT NULL,
    CONSTRAINT pyramid_run_rows_array CHECK (jsonb_typeof(rows) = 'array'),
    CONSTRAINT pyramid_run_result_array CHECK (jsonb_typeof(result) = 'array')
);

CREATE INDEX pyramid_run_session_id_idx ON pyramid_run (session_id);
CREATE INDEX pyramid_run_plan_item_id_idx ON pyramid_run (plan_item_id);
CREATE INDEX pyramid_run_user_id_idx ON pyramid_run (user_id);

-- A made rep, and the top row's run, are ordinary catches observations, so
-- the best, the mean and goals read them as they read any other. These say
-- which run and row a log was made in.
ALTER TABLE practice_log
    ADD COLUMN pyramid_run_id uuid,
    ADD COLUMN pyramid_row smallint,
    -- A log outlives its run (an entry removed for good takes its runs
    -- with it), and then only its row is left, which nothing reads.
    ADD CONSTRAINT practice_log_pyramid_run_fk FOREIGN KEY (pyramid_run_id)
        REFERENCES pyramid_run (id) ON DELETE SET NULL,
    ADD CONSTRAINT practice_log_pyramid_row CHECK ((pyramid_run_id IS NULL OR pyramid_row IS NOT NULL) AND (pyramid_row IS NULL OR pyramid_row >= 0));

CREATE INDEX practice_log_pyramid_run_id_idx ON practice_log (pyramid_run_id) WHERE pyramid_run_id IS NOT NULL;

-- +goose Down
DROP INDEX practice_log_pyramid_run_id_idx;
ALTER TABLE practice_log
    DROP CONSTRAINT practice_log_pyramid_row,
    DROP CONSTRAINT practice_log_pyramid_run_fk,
    DROP COLUMN pyramid_row,
    DROP COLUMN pyramid_run_id;
DROP TABLE pyramid_run;
ALTER TABLE plan_item DROP COLUMN pyramid;
