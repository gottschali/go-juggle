-- +goose Up
-- A trick's own hand movement (read from a Library of Juggling GIF or
-- edited in the animator) and its rules of the choreography model (doc/adr/
-- 0015) don't fit the 1 KiB that 00038 allowed for a few settings: the
-- review's movements run to 2 KiB as jsonb text. The server checks the shape
-- and bounds each part (service.TrickAnimation); the column keeps only a
-- ceiling well above what those bounds let through in practice.
ALTER TABLE tricks DROP CONSTRAINT tricks_animation_check;
ALTER TABLE tricks ADD CONSTRAINT tricks_animation_check
    CHECK (animation IS NULL OR (jsonb_typeof(animation) = 'object' AND length(animation::text) <= 65536));

-- +goose Down
ALTER TABLE tricks DROP CONSTRAINT tricks_animation_check;
ALTER TABLE tricks ADD CONSTRAINT tricks_animation_check
    CHECK (animation IS NULL OR (jsonb_typeof(animation) = 'object' AND length(animation::text) <= 1024));
