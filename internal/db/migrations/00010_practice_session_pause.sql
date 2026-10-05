-- +goose Up
-- A running session can be paused and resumed. paused_at is set while it
-- is paused; paused_seconds totals the pauses already over, so the time
-- practiced is ended_at - started_at - paused_seconds. Ending a paused
-- session folds its open pause into paused_seconds.
ALTER TABLE practice_session
    ADD COLUMN paused_at timestamptz,
    ADD COLUMN paused_seconds integer NOT NULL DEFAULT 0 CHECK (paused_seconds >= 0),
    ADD CHECK (paused_at IS NULL OR ended_at IS NULL);

-- +goose Down
ALTER TABLE practice_session
    DROP COLUMN paused_seconds,
    DROP COLUMN paused_at;
