-- +goose Up
ALTER TABLE practice_session ADD COLUMN map_tag text, ADD COLUMN link_url text;
CREATE INDEX practice_log_user_feed_idx ON practice_log (user_id, performed_at DESC, id DESC)
    WHERE deleted_at IS NULL;

-- +goose Down
DROP INDEX practice_log_user_feed_idx;
ALTER TABLE practice_session DROP COLUMN map_tag, DROP COLUMN link_url;
