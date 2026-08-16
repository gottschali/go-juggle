-- +goose Up
CREATE TABLE tricks (
    id         uuid PRIMARY KEY,
    owner_id   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name       text NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    deleted_at timestamptz
);

CREATE INDEX tricks_owner_id_idx ON tricks (owner_id);

CREATE TABLE trick_lists (
    id         uuid PRIMARY KEY,
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name       text NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    deleted_at timestamptz
);

CREATE INDEX trick_lists_user_id_idx ON trick_lists (user_id);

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
    updated_at    timestamptz NOT NULL,
    deleted_at    timestamptz,
    PRIMARY KEY (trick_list_id, trick_id)
);

CREATE INDEX trick_list_items_list_position_idx ON trick_list_items (trick_list_id, position);
CREATE INDEX trick_list_items_trick_id_idx ON trick_list_items (trick_id);

-- +goose Down
DROP TABLE trick_list_items;
DROP TABLE trick_lists;
DROP TABLE tricks;
