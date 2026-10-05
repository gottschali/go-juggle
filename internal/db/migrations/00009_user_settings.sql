-- +goose Up
-- One row per user who changed a setting; a missing row means all
-- defaults. A typed column per setting rather than a JSON blob, so each
-- has a real default and type.
CREATE TABLE user_settings (
    user_id            uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    -- Remind the user (in the app, and as a badge on the installed app's
    -- icon) on days they haven't practiced yet. Off by default: reminders
    -- are opt-in.
    practice_reminders boolean NOT NULL DEFAULT false,
    updated_at         timestamptz NOT NULL
);

-- +goose Down
DROP TABLE user_settings;
