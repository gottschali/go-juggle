-- +goose Up
ALTER TABLE tricks
    ADD COLUMN published_by uuid REFERENCES users (id) ON DELETE SET NULL,
    ADD COLUMN published_at timestamptz;

DROP INDEX tricks_owner_name_unique_idx;
CREATE UNIQUE INDEX tricks_owner_name_unique_idx
    ON tricks (owner_id, name) WHERE deleted_at IS NULL AND visibility = 'private';
DROP INDEX tricks_owner_nameless_siteswap_unique_idx;
CREATE UNIQUE INDEX tricks_owner_nameless_siteswap_unique_idx
    ON tricks (owner_id, siteswap_id) WHERE name IS NULL AND deleted_at IS NULL AND visibility = 'private';
CREATE UNIQUE INDEX tricks_community_name_idx
    ON tricks (lower(name), COALESCE(num_props, 0)) WHERE name IS NOT NULL AND deleted_at IS NULL AND visibility = 'public';
CREATE UNIQUE INDEX tricks_community_nameless_idx
    ON tricks (siteswap_id) WHERE name IS NULL AND deleted_at IS NULL AND visibility = 'public';

-- History is independent of the published trick. Removing an entry does not
-- return a publication slot to its author.
CREATE TABLE trick_publications (
    id uuid PRIMARY KEY,
    publisher_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    published_at timestamptz NOT NULL
);
CREATE INDEX trick_publications_window_idx ON trick_publications (publisher_id, published_at DESC);

-- +goose Down
DROP TABLE trick_publications;
DROP INDEX tricks_community_nameless_idx;
DROP INDEX tricks_community_name_idx;
DROP INDEX tricks_owner_nameless_siteswap_unique_idx;
CREATE UNIQUE INDEX tricks_owner_nameless_siteswap_unique_idx
    ON tricks (owner_id, siteswap_id) WHERE name IS NULL AND deleted_at IS NULL;
DROP INDEX tricks_owner_name_unique_idx;
CREATE UNIQUE INDEX tricks_owner_name_unique_idx
    ON tricks (owner_id, name) WHERE deleted_at IS NULL;
ALTER TABLE tricks DROP COLUMN published_at, DROP COLUMN published_by;
