-- +goose Up
-- The props a juggler juggles, in their order (doc/adr/0014): shown on
-- their public profile, offered first by prop pickers, and the library's
-- default prop filter. Text, as the driver reads no arrays of an enum; the
-- check casts them, so only prop_kind's values are stored.
ALTER TABLE user_profile ADD COLUMN props text[] NOT NULL DEFAULT '{}'
    CONSTRAINT user_profile_props_kinds CHECK (props::prop_kind[] IS NOT NULL);

-- +goose Down
ALTER TABLE user_profile DROP COLUMN props;
