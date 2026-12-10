-- +goose Up
ALTER TABLE practice_session ADD COLUMN map_tag text, ADD COLUMN link_url text;
CREATE INDEX practice_log_user_feed_idx ON practice_log (user_id, performed_at DESC, id DESC)
    WHERE deleted_at IS NULL;

CREATE OR REPLACE TRIGGER practice_session_badge_recalculation
AFTER INSERT OR UPDATE OF user_id, started_at, deleted_at, latitude, longitude ON practice_session
FOR EACH ROW EXECUTE FUNCTION enqueue_badge_recalculation();

INSERT INTO badge_recalculation (user_id)
SELECT DISTINCT s.user_id
FROM practice_session s JOIN users u ON u.id = s.user_id
WHERE s.deleted_at IS NULL AND s.status <> 'planned' AND s.latitude IS NOT NULL
    AND NOT u.is_guest AND NOT u.is_system
ON CONFLICT (user_id) DO UPDATE SET revision = EXCLUDED.revision;

-- +goose Down
CREATE OR REPLACE TRIGGER practice_session_badge_recalculation
AFTER INSERT OR UPDATE OF user_id, started_at, deleted_at ON practice_session
FOR EACH ROW EXECUTE FUNCTION enqueue_badge_recalculation();

DELETE FROM earned_badge WHERE badge = 'first-map-pin';
DROP INDEX practice_log_user_feed_idx;
ALTER TABLE practice_session DROP COLUMN map_tag, DROP COLUMN link_url;
