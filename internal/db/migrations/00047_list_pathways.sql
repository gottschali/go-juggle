-- Pathway lists (#407): a list can say which of its items come after which,
-- so a learning path is a DAG rather than only a sequence. The edges are the
-- list owner's own data. In a 'sequence' list the order is the path; in a
-- 'pathway' list the position order is for display and tie-breaking only.
-- Edges are kept when a list goes back to a sequence, so switching modes
-- loses nothing.

-- +goose Up
CREATE TYPE list_mode AS ENUM ('sequence', 'pathway');

ALTER TABLE trick_lists ADD COLUMN mode list_mode NOT NULL DEFAULT 'sequence';

-- An edge names two items of the same list, which this unique index lets
-- the composite foreign keys below enforce.
CREATE UNIQUE INDEX trick_list_items_list_id_idx ON trick_list_items (trick_list_id, id);

-- Membership only, like trick_tags: an edge is there or not, so it is hard
-- deleted. An edge to a removed (soft-deleted) item stays but is ignored on
-- read; removing an item through the API deletes its edges.
CREATE TABLE trick_list_edges (
    trick_list_id uuid NOT NULL REFERENCES trick_lists (id) ON DELETE CASCADE,
    from_item_id  uuid NOT NULL,
    to_item_id    uuid NOT NULL,
    created_at    timestamptz NOT NULL,
    created_by    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    PRIMARY KEY (from_item_id, to_item_id),
    FOREIGN KEY (trick_list_id, from_item_id) REFERENCES trick_list_items (trick_list_id, id) ON DELETE CASCADE,
    FOREIGN KEY (trick_list_id, to_item_id) REFERENCES trick_list_items (trick_list_id, id) ON DELETE CASCADE,
    CHECK (from_item_id <> to_item_id)
);

CREATE INDEX trick_list_edges_list_idx ON trick_list_edges (trick_list_id);
CREATE INDEX trick_list_edges_to_idx ON trick_list_edges (to_item_id);

-- "I can do this", per user: the viewer's own tick on an item of any list
-- they can read, for entries without goals to achieve. Hard deleted when
-- unticked.
CREATE TABLE trick_list_item_ticks (
    user_id   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    item_id   uuid NOT NULL REFERENCES trick_list_items (id) ON DELETE CASCADE,
    ticked_at timestamptz NOT NULL,
    PRIMARY KEY (user_id, item_id)
);

CREATE INDEX trick_list_item_ticks_item_idx ON trick_list_item_ticks (item_id);

-- +goose Down
DROP TABLE trick_list_item_ticks;
DROP TABLE trick_list_edges;
DROP INDEX trick_list_items_list_id_idx;
ALTER TABLE trick_lists DROP COLUMN mode;
DROP TYPE list_mode;
