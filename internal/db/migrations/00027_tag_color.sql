-- +goose Up
-- A tag's optional color, as a palette name the frontend knows (the
-- Mantine color names in apps/web/src/colors.ts). NULL means the app
-- picks one from the tag's id, as it did before. Kept as a loose token
-- rather than an enum: which names the palette offers is the frontend's
-- business, and an unknown one falls back to the derived color.
ALTER TABLE tags ADD COLUMN color text CHECK (color ~ '^[a-z]{2,16}$');

-- +goose Down
ALTER TABLE tags DROP COLUMN color;
