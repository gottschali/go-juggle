-- +goose Up
ALTER TYPE hand_side ADD VALUE IF NOT EXISTS 'both';
ALTER TABLE practice_log
    ADD CONSTRAINT practice_log_single_hand CHECK (side::text <> 'both');

-- +goose Down
-- Refuse to discard saved two-hand requirements when rolling back.
-- +goose StatementBegin
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM practice_criterion WHERE side::text = 'both')
       OR EXISTS (SELECT 1 FROM plan_item WHERE side::text = 'both')
       OR EXISTS (SELECT 1 FROM practice_template_item WHERE side::text = 'both')
       OR EXISTS (SELECT 1 FROM goal WHERE side::text = 'both') THEN
        RAISE EXCEPTION 'Cannot roll back while two-hand targets are stored';
    END IF;
END;
$$;
-- +goose StatementEnd
ALTER TABLE practice_log DROP CONSTRAINT practice_log_single_hand;

-- PostgreSQL cannot remove an enum label in place. Recreate the original
-- type and the view that depends on the log column.
DROP VIEW practice_reading;
ALTER TYPE hand_side RENAME TO hand_side_with_both;
CREATE TYPE hand_side AS ENUM ('left', 'right');
ALTER TABLE practice_log ALTER COLUMN side TYPE hand_side USING side::text::hand_side;
ALTER TABLE practice_criterion ALTER COLUMN side TYPE hand_side USING side::text::hand_side;
ALTER TABLE plan_item ALTER COLUMN side TYPE hand_side USING side::text::hand_side;
ALTER TABLE practice_template_item ALTER COLUMN side TYPE hand_side USING side::text::hand_side;
ALTER TABLE goal ALTER COLUMN side TYPE hand_side USING side::text::hand_side;
DROP TYPE hand_side_with_both;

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
