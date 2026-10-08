-- +goose Up
-- A project's optional icon: one grapheme, typically an emoji, shown on
-- its goals. The service checks it is a single grapheme; the length cap
-- only bounds what a long emoji sequence may take.
ALTER TABLE project ADD COLUMN icon text CHECK (char_length(icon) BETWEEN 1 AND 16);

-- +goose Down
ALTER TABLE project DROP COLUMN icon;
