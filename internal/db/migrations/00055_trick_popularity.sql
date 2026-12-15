-- +goose Up
-- How widely a trick is juggled outside this app, so the community catalog
-- can rank by it before many of our own users hold the trick. Seeded from
-- juggling-records.com's juggler counts.
ALTER TABLE tricks ADD COLUMN popularity integer NOT NULL DEFAULT 0 CHECK (popularity >= 0);

-- +goose Down
ALTER TABLE tricks DROP COLUMN popularity;
