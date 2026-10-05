-- +goose Up
-- Light or dark, or 'auto' to follow the system's preference (the
-- default).
CREATE TYPE color_scheme AS ENUM ('auto', 'light', 'dark');

ALTER TABLE user_settings ADD COLUMN color_scheme color_scheme NOT NULL DEFAULT 'auto';

-- +goose Down
ALTER TABLE user_settings DROP COLUMN color_scheme;
DROP TYPE color_scheme;
