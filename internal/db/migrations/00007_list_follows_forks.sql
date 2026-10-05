-- +goose Up
-- A fork is an independent copy of someone's list: its own items, its own
-- owner. forked_from_id only records where it came from (for attribution
-- and the source's fork count); it doesn't keep the two in sync.
ALTER TABLE trick_lists ADD COLUMN forked_from_id uuid REFERENCES trick_lists (id) ON DELETE SET NULL;
CREATE INDEX trick_lists_forked_from_id_idx ON trick_lists (forked_from_id) WHERE forked_from_id IS NOT NULL;

-- Following a public list adds it to the follower's library without
-- copying it: they see the owner's current version. Membership only, like
-- trick_tags: unfollowing is a hard delete.
CREATE TABLE trick_list_follows (
    user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    trick_list_id uuid NOT NULL REFERENCES trick_lists (id) ON DELETE CASCADE,
    created_at    timestamptz NOT NULL,
    PRIMARY KEY (user_id, trick_list_id)
);

-- Backs the per-list follower counts that rank public lists by popularity.
CREATE INDEX trick_list_follows_list_idx ON trick_list_follows (trick_list_id);

-- +goose Down
DROP TABLE trick_list_follows;
DROP INDEX trick_lists_forked_from_id_idx;
ALTER TABLE trick_lists DROP COLUMN forked_from_id;
