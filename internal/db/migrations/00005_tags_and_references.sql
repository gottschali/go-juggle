-- +goose Up
CREATE TYPE ref_kind AS ENUM ('variation', 'prerequisite', 'related');

CREATE TABLE tags (
    id         uuid PRIMARY KEY,
    -- NULL owner_id means a fixed (system) tag, shared by every user.
    owner_id   uuid REFERENCES users (id) ON DELETE CASCADE,
    name       text NOT NULL,
    is_fixed   boolean NOT NULL,
    created_at timestamptz NOT NULL,
    created_by uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    updated_at timestamptz NOT NULL,
    updated_by uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    deleted_at timestamptz,
    deleted_by uuid REFERENCES users (id) ON DELETE CASCADE,
    CHECK (is_fixed = (owner_id IS NULL)),
    CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

-- Partial, not plain, unique: a tombstoned tag's name is free to reuse.
CREATE UNIQUE INDEX tags_owner_name_unique_idx ON tags (owner_id, name) WHERE owner_id IS NOT NULL AND deleted_at IS NULL;
CREATE UNIQUE INDEX tags_fixed_name_unique_idx ON tags (name) WHERE owner_id IS NULL AND deleted_at IS NULL;

-- Membership only, like trick_list_items: a tag is either assigned to a
-- trick or it isn't, never edited in place, so there's no updated_at/by.
-- No soft delete either: unlike tags themselves, an assignment carries no
-- history worth keeping, so removal is a hard delete and re-adding it
-- just inserts a fresh row.
CREATE TABLE trick_tags (
    trick_id   uuid NOT NULL REFERENCES tricks (id) ON DELETE CASCADE,
    tag_id     uuid NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
    tagged_by  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL,
    PRIMARY KEY (trick_id, tag_id, tagged_by)
);

CREATE INDEX trick_tags_tag_id_idx ON trick_tags (tag_id);

CREATE TABLE trick_references (
    id            uuid PRIMARY KEY,
    from_trick_id uuid NOT NULL REFERENCES tricks (id) ON DELETE CASCADE,
    to_trick_id   uuid NOT NULL REFERENCES tricks (id) ON DELETE CASCADE,
    kind          ref_kind NOT NULL,
    created_at    timestamptz NOT NULL,
    created_by    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    deleted_at    timestamptz,
    deleted_by    uuid REFERENCES users (id) ON DELETE CASCADE,
    CHECK (from_trick_id <> to_trick_id),
    CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

CREATE UNIQUE INDEX trick_references_unique_idx ON trick_references (from_trick_id, to_trick_id, kind) WHERE deleted_at IS NULL;
CREATE INDEX trick_references_to_trick_id_idx ON trick_references (to_trick_id);

-- +goose Down
DROP TABLE trick_references;
DROP TABLE trick_tags;
DROP TABLE tags;
DROP TYPE ref_kind;
