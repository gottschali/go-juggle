-- +goose Up
-- Retrofit created_by/updated_by/deleted_by onto the owned entities #75
-- shipped without them, backfilled from their existing ownership column.
-- No real data exists pre-launch, so this is a one-time cost now rather
-- than a harder migration later. created_by/updated_by/deleted_by cascade
-- like the primary ownership column: there's no collaboration model yet,
-- so a resource's creator and owner are always the same user, and this
-- should be revisited if that ever changes.

ALTER TABLE tricks
    ADD COLUMN created_by uuid REFERENCES users (id) ON DELETE CASCADE,
    ADD COLUMN updated_by uuid REFERENCES users (id) ON DELETE CASCADE,
    ADD COLUMN deleted_by uuid REFERENCES users (id) ON DELETE CASCADE;
UPDATE tricks SET created_by = owner_id, updated_by = owner_id;
UPDATE tricks SET deleted_by = owner_id WHERE deleted_at IS NOT NULL;
ALTER TABLE tricks
    ALTER COLUMN created_by SET NOT NULL,
    ALTER COLUMN updated_by SET NOT NULL,
    ADD CONSTRAINT tricks_deleted_consistency CHECK ((deleted_at IS NULL) = (deleted_by IS NULL));

ALTER TABLE trick_lists
    ADD COLUMN created_by uuid REFERENCES users (id) ON DELETE CASCADE,
    ADD COLUMN updated_by uuid REFERENCES users (id) ON DELETE CASCADE,
    ADD COLUMN deleted_by uuid REFERENCES users (id) ON DELETE CASCADE;
UPDATE trick_lists SET created_by = user_id, updated_by = user_id;
UPDATE trick_lists SET deleted_by = user_id WHERE deleted_at IS NOT NULL;
ALTER TABLE trick_lists
    ALTER COLUMN created_by SET NOT NULL,
    ALTER COLUMN updated_by SET NOT NULL,
    ADD CONSTRAINT trick_lists_deleted_consistency CHECK ((deleted_at IS NULL) = (deleted_by IS NULL));

-- trick_list_items has no created_at at all yet either (#75's minimal
-- slice only tracked updated_at/deleted_at for it); backfill created_at
-- from updated_at since that's the closest available signal.
ALTER TABLE trick_list_items
    ADD COLUMN created_at timestamptz,
    ADD COLUMN created_by uuid REFERENCES users (id) ON DELETE CASCADE,
    ADD COLUMN updated_by uuid REFERENCES users (id) ON DELETE CASCADE,
    ADD COLUMN deleted_by uuid REFERENCES users (id) ON DELETE CASCADE;
UPDATE trick_list_items tli
SET created_at = tli.updated_at,
    created_by = tl.user_id,
    updated_by = tl.user_id
FROM trick_lists tl
WHERE tli.trick_list_id = tl.id;
UPDATE trick_list_items tli
SET deleted_by = tl.user_id
FROM trick_lists tl
WHERE tli.trick_list_id = tl.id AND tli.deleted_at IS NOT NULL;
ALTER TABLE trick_list_items
    ALTER COLUMN created_at SET NOT NULL,
    ALTER COLUMN created_by SET NOT NULL,
    ALTER COLUMN updated_by SET NOT NULL,
    ADD CONSTRAINT trick_list_items_deleted_consistency CHECK ((deleted_at IS NULL) = (deleted_by IS NULL));

-- #75 only indexed (trick_list_id, position) for query performance; #85
-- calls for it to actually be unique (two items in the same list can't
-- share a position). Partial, not plain, so a tombstoned item's old slot
-- is free to reuse. This unique index also serves ListTrickListItems'
-- WHERE trick_list_id = $1 AND deleted_at IS NULL ORDER BY position just
-- as well as the plain index it replaces.
DROP INDEX trick_list_items_list_position_idx;
CREATE UNIQUE INDEX trick_list_items_list_position_idx ON trick_list_items (trick_list_id, position) WHERE deleted_at IS NULL;

-- Trick identity: a trick is identified by a user-given name, a linked
-- siteswap, or both — never neither. relax name to nullable so a
-- siteswap-only trick (e.g. generated from the pattern library) is valid.
ALTER TABLE tricks
    ALTER COLUMN name DROP NOT NULL,
    ADD COLUMN siteswap_id uuid REFERENCES siteswaps (id),
    ADD CONSTRAINT tricks_name_or_siteswap CHECK (name IS NOT NULL OR siteswap_id IS NOT NULL);

-- Partial, not plain, unique: only live (non-tombstoned) rows compete for a
-- name or a nameless-trick-per-siteswap slot, so re-adding a previously
-- deleted trick's name isn't permanently blocked.
CREATE UNIQUE INDEX tricks_name_unique_idx ON tricks (name) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX tricks_nameless_siteswap_unique_idx ON tricks (siteswap_id) WHERE name IS NULL AND deleted_at IS NULL;

-- +goose Down
DROP INDEX tricks_nameless_siteswap_unique_idx;
DROP INDEX tricks_name_unique_idx;
ALTER TABLE tricks
    DROP CONSTRAINT tricks_name_or_siteswap,
    DROP COLUMN siteswap_id,
    ALTER COLUMN name SET NOT NULL;

DROP INDEX trick_list_items_list_position_idx;
CREATE INDEX trick_list_items_list_position_idx ON trick_list_items (trick_list_id, position);

ALTER TABLE trick_list_items
    DROP CONSTRAINT trick_list_items_deleted_consistency,
    DROP COLUMN deleted_by,
    DROP COLUMN updated_by,
    DROP COLUMN created_by,
    DROP COLUMN created_at;

ALTER TABLE trick_lists
    DROP CONSTRAINT trick_lists_deleted_consistency,
    DROP COLUMN deleted_by,
    DROP COLUMN updated_by,
    DROP COLUMN created_by;

ALTER TABLE tricks
    DROP CONSTRAINT tricks_deleted_consistency,
    DROP COLUMN deleted_by,
    DROP COLUMN updated_by,
    DROP COLUMN created_by;
