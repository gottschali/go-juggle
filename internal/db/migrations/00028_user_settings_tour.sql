-- +goose Up
-- Whether the user finished or dismissed the guided tour of the app's
-- core flow. A new account takes it once; the settings can rerun it.
ALTER TABLE user_settings ADD COLUMN tour_completed boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE user_settings DROP COLUMN tour_completed;
