-- +goose Up
-- The side a one-sided pattern was juggled on. A pattern with an even
-- period, like 7441, always throws each throw from the same hand, so it
-- can be done two ways round: one trick, practiced (and aimed at) on
-- either side. NULL when it doesn't apply or wasn't said. A goal with a
-- side only counts logs on that side.
CREATE TYPE hand_side AS ENUM ('left', 'right');
ALTER TABLE practice_log ADD COLUMN side hand_side;
ALTER TABLE goal ADD COLUMN side hand_side;

-- The built-in left and right tags stood in for this on whole tricks,
-- which is not what they were meant for; they go, with their assignments
-- (trick_tags cascades).
DELETE FROM tags WHERE owner_id IS NULL AND name IN ('left', 'right');

-- +goose Down
ALTER TABLE goal DROP COLUMN side;
ALTER TABLE practice_log DROP COLUMN side;
DROP TYPE hand_side;
