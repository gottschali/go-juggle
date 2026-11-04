-- +goose Up
-- How a trick is animated (#283): the animator's settings as the web app
-- keeps them (apps/web/src/lib/animatorSettings.ts), any of them left out
-- for the animator's default, e.g. {"preset": "millsmess"}. NULL animates
-- the trick with the defaults. The server checks the shape
-- (service.TrickAnimation); the column only that it is a small object.
ALTER TABLE tricks ADD COLUMN animation jsonb
    CHECK (animation IS NULL OR (jsonb_typeof(animation) = 'object' AND length(animation::text) <= 1024));

-- +goose Down
ALTER TABLE tricks DROP COLUMN animation;
