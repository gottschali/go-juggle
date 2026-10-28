-- +goose Up
-- A milestone is a goal that matters much more than the others (#275):
-- still a goal, with its trick, target and list, only flagged. The
-- service keeps a user to a few open ones at a time.
ALTER TABLE goal ADD COLUMN milestone boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE goal DROP COLUMN milestone;
