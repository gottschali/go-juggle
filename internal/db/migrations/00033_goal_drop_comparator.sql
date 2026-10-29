-- +goose Up
-- A goal is something to reach: at least so many catches, at least so long
-- a run. A practice bar keeps its comparator (a warmup can cap a pattern at
-- so many catches), but "at most" was never offered for a goal and means
-- nothing as one, so goals lose the column and every stat goal reads as
-- stat >= target. The app only ever created gte goals; an lte one could
-- only come through the API, and there is no gte goal it could become, so
-- it is dropped.
DELETE FROM goal WHERE comparator = 'lte';
ALTER TABLE goal
    DROP CONSTRAINT goal_kind_check,
    DROP COLUMN comparator,
    ADD CONSTRAINT goal_kind_check CHECK (
        (description IS NULL AND metric IS NOT NULL AND stat IS NOT NULL AND target IS NOT NULL)
        OR (description IS NOT NULL AND metric IS NULL AND stat IS NULL AND target IS NULL
            AND window_sessions IS NULL)
    );

-- +goose Down
ALTER TABLE goal ADD COLUMN comparator comparator;
UPDATE goal SET comparator = 'gte' WHERE description IS NULL;
ALTER TABLE goal
    DROP CONSTRAINT goal_kind_check,
    ADD CONSTRAINT goal_kind_check CHECK (
        (description IS NULL AND metric IS NOT NULL AND stat IS NOT NULL AND comparator IS NOT NULL AND target IS NOT NULL)
        OR (description IS NOT NULL AND metric IS NULL AND stat IS NULL AND comparator IS NULL AND target IS NULL
            AND window_sessions IS NULL)
    );
