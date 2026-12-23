-- +goose Up
-- A shared goal not reached yet links to its progress as it stands when the
-- link is opened, not as it stood when it was shared: the share keeps the
-- goal, and a deleted goal takes the link with it.
ALTER TABLE achievement_share ADD COLUMN goal_id uuid REFERENCES goal (id) ON DELETE CASCADE;

-- +goose Down
ALTER TABLE achievement_share DROP COLUMN goal_id;
