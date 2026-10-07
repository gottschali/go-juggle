-- +goose Up
-- Whether the user wants the occasional email about news, like new
-- features. Off unless they opt in (at sign-up or in their settings); the
-- address is never shared with third parties.
ALTER TABLE user_settings ADD COLUMN news_emails boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE user_settings DROP COLUMN news_emails;
