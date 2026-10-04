-- +goose Up
-- created_by/updated_by/deleted_by cascade like the primary ownership
-- column (owner_id/user_id): there's no collaboration model yet, so a
-- resource's creator and owner are always the same user. Revisit if that
-- ever changes.

-- A trick is identified by a user-given name, a linked siteswap, or both —
-- never neither. name is nullable so a siteswap-only trick (e.g. generated
-- from the pattern library) is valid.
CREATE TABLE tricks (
    id          uuid PRIMARY KEY,
    owner_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name        text,
    siteswap_id uuid REFERENCES siteswaps (id),
    -- The trick's published metadata, shared by everyone who can read it.
    -- A user's own take on a trick (notes, a personal difficulty rating)
    -- lives in trick_notes instead, so it never overwrites these.
    description text,
    difficulty  smallint CHECK (difficulty BETWEEN 1 AND 10),
    num_props   smallint CHECK (num_props >= 1),
    created_at  timestamptz NOT NULL,
    created_by  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    updated_at  timestamptz NOT NULL,
    updated_by  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    deleted_at  timestamptz,
    deleted_by  uuid REFERENCES users (id) ON DELETE CASCADE,
    CHECK (name IS NOT NULL OR siteswap_id IS NOT NULL),
    CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

CREATE INDEX tricks_owner_id_idx ON tricks (owner_id);
-- Scoped to owner_id: every user (and the built-in lists' system account)
-- has their own "Cascade". Partial, not plain, unique: only live
-- (non-tombstoned) rows compete for a name or a nameless-trick-per-siteswap
-- slot, so re-adding a previously deleted trick's name isn't permanently
-- blocked.
CREATE UNIQUE INDEX tricks_owner_name_unique_idx ON tricks (owner_id, name) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX tricks_owner_nameless_siteswap_unique_idx ON tricks (owner_id, siteswap_id) WHERE name IS NULL AND deleted_at IS NULL;

-- private: only the owner sees the list. public: everyone can read it and
-- every trick on it (see TrickService.GetReadable). There's no unlisted
-- tier: it would differ from public only by staying out of the index,
-- which means nothing until lists can be shared by link.
CREATE TYPE list_visibility AS ENUM ('private', 'public');

-- Built-in lists ("Library of Juggling", ...) are ordinary rows owned by a
-- seeded system account and marked public. Ownership already makes them
-- read-only to everyone else, so they need no is_fixed flag like tags do.
CREATE TABLE trick_lists (
    id          uuid PRIMARY KEY,
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name        text NOT NULL,
    description text,
    -- A Phosphor icon name, chosen in the UI. Free text: the icon set is a
    -- frontend concern, and an unknown name just falls back to a default.
    icon        text,
    visibility  list_visibility NOT NULL DEFAULT 'private',
    created_at  timestamptz NOT NULL,
    created_by  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    updated_at  timestamptz NOT NULL,
    updated_by  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    deleted_at  timestamptz,
    deleted_by  uuid REFERENCES users (id) ON DELETE CASCADE,
    CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

CREATE INDEX trick_lists_user_id_idx ON trick_lists (user_id);
CREATE INDEX trick_lists_public_name_idx ON trick_lists (name) WHERE visibility = 'public' AND deleted_at IS NULL;

-- Membership and order, nothing else: per-item notes/tags belong to the
-- user's relationship with a trick, not to a specific list membership.
CREATE TABLE trick_list_items (
    trick_list_id uuid NOT NULL REFERENCES trick_lists (id) ON DELETE CASCADE,
    trick_id      uuid NOT NULL REFERENCES tricks (id) ON DELETE CASCADE,
    -- COLLATE "C": fracindex's ordering guarantee is plain byte-wise
    -- comparison. The database default collation on glibc systems sorts
    -- case differently (e.g. "Va" < "VA"), which would silently reorder
    -- list items and feed fracindex a prev > next pair.
    position      text COLLATE "C" NOT NULL,
    created_at    timestamptz NOT NULL,
    created_by    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    updated_at    timestamptz NOT NULL,
    updated_by    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    deleted_at    timestamptz,
    deleted_by    uuid REFERENCES users (id) ON DELETE CASCADE,
    PRIMARY KEY (trick_list_id, trick_id),
    CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

-- Partial, not plain, unique: two live items in the same list can't share a
-- position, but a tombstoned item's old slot is free to reuse. Also serves
-- ListTrickListItems' WHERE trick_list_id = $1 AND deleted_at IS NULL
-- ORDER BY position just as well as a plain index would.
CREATE UNIQUE INDEX trick_list_items_list_position_idx ON trick_list_items (trick_list_id, position) WHERE deleted_at IS NULL;
CREATE INDEX trick_list_items_trick_id_idx ON trick_list_items (trick_id);

-- +goose Down
DROP TABLE trick_list_items;
DROP TABLE trick_lists;
DROP TYPE list_visibility;
DROP TABLE tricks;
