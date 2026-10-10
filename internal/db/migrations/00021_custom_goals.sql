-- +goose Up
-- A custom goal is a short text ("PLZ Challenge 1663: juggle it there")
-- instead of a target on a stat. Nothing logged can meet it, so only its
-- owner ticks it off: practice doesn't complete it the way it completes a
-- "best >= 100 catches" goal. A goal is either kind, never both: a stat
-- goal has metric, stat, comparator and target; a custom goal has a
-- description and none of them.
ALTER TABLE goal
    ALTER COLUMN metric DROP NOT NULL,
    ALTER COLUMN stat DROP NOT NULL,
    ALTER COLUMN comparator DROP NOT NULL,
    ALTER COLUMN target DROP NOT NULL,
    ADD COLUMN description text CHECK (char_length(btrim(description)) BETWEEN 1 AND 200),
    ADD CONSTRAINT goal_kind_check CHECK (
        (description IS NULL AND metric IS NOT NULL AND stat IS NOT NULL AND comparator IS NOT NULL AND target IS NOT NULL)
        OR (description IS NOT NULL AND metric IS NULL AND stat IS NULL AND comparator IS NULL AND target IS NULL
            AND window_sessions IS NULL)
    );

-- +goose Down
DELETE FROM goal WHERE description IS NOT NULL;
ALTER TABLE goal
    DROP CONSTRAINT goal_kind_check,
    DROP COLUMN description,
    ALTER COLUMN metric SET NOT NULL,
    ALTER COLUMN stat SET NOT NULL,
    ALTER COLUMN comparator SET NOT NULL,
    ALTER COLUMN target SET NOT NULL;
