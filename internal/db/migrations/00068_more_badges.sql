-- +goose Up
-- The badges of #421 read more tables and columns than the first ones did.
CREATE OR REPLACE TRIGGER practice_log_badge_recalculation
AFTER INSERT OR UPDATE OF user_id, trick_id, prop, sum_value, max_value, duration_seconds, performed_at, deleted_at ON practice_log
FOR EACH ROW EXECUTE FUNCTION enqueue_badge_recalculation();

CREATE OR REPLACE TRIGGER practice_session_badge_recalculation
AFTER INSERT OR UPDATE OF user_id, started_at, deleted_at, latitude, longitude, scheduled_for ON practice_session
FOR EACH ROW EXECUTE FUNCTION enqueue_badge_recalculation();

CREATE OR REPLACE TRIGGER user_profile_badge_recalculation
AFTER INSERT OR UPDATE OF user_id, show_badges, public, picture_url, picture_media_id, links ON user_profile
FOR EACH ROW WHEN (NEW.show_badges)
EXECUTE FUNCTION enqueue_badge_recalculation();

CREATE OR REPLACE TRIGGER trick_badge_recalculation
AFTER INSERT OR UPDATE OF owner_id, siteswap_id, num_props, prop ON tricks
FOR EACH ROW EXECUTE FUNCTION enqueue_badge_recalculation();

CREATE OR REPLACE TRIGGER trick_list_badge_recalculation
AFTER INSERT OR UPDATE OF user_id, visibility ON trick_lists
FOR EACH ROW EXECUTE FUNCTION enqueue_badge_recalculation();

CREATE OR REPLACE TRIGGER goal_badge_recalculation
AFTER INSERT OR UPDATE OF user_id, target, stat, prop, milestone, achieved_at ON goal
FOR EACH ROW EXECUTE FUNCTION enqueue_badge_recalculation();

CREATE TRIGGER trick_library_badge_recalculation
AFTER INSERT OR UPDATE OF user_id, archived_at ON trick_library
FOR EACH ROW EXECUTE FUNCTION enqueue_badge_recalculation();

CREATE TRIGGER game_records_badge_recalculation
AFTER INSERT OR UPDATE OF user_id, cleared_level, hardcore_best ON game_records
FOR EACH ROW EXECUTE FUNCTION enqueue_badge_recalculation();

CREATE TRIGGER practice_template_badge_recalculation
AFTER INSERT OR UPDATE OF user_id ON practice_template
FOR EACH ROW EXECUTE FUNCTION enqueue_badge_recalculation();

CREATE TRIGGER feedback_badge_recalculation
AFTER INSERT OR UPDATE OF user_id ON feedback
FOR EACH ROW EXECUTE FUNCTION enqueue_badge_recalculation();

-- Award what jugglers have already done.
INSERT INTO badge_recalculation (user_id)
SELECT id FROM users WHERE NOT is_guest AND NOT is_system
ON CONFLICT (user_id) DO UPDATE SET revision = EXCLUDED.revision;

-- +goose Down
DROP TRIGGER feedback_badge_recalculation ON feedback;
DROP TRIGGER practice_template_badge_recalculation ON practice_template;
DROP TRIGGER game_records_badge_recalculation ON game_records;
DROP TRIGGER trick_library_badge_recalculation ON trick_library;

CREATE OR REPLACE TRIGGER goal_badge_recalculation
AFTER INSERT OR UPDATE OF user_id ON goal
FOR EACH ROW EXECUTE FUNCTION enqueue_badge_recalculation();

CREATE OR REPLACE TRIGGER trick_list_badge_recalculation
AFTER INSERT OR UPDATE OF user_id ON trick_lists
FOR EACH ROW EXECUTE FUNCTION enqueue_badge_recalculation();

CREATE OR REPLACE TRIGGER trick_badge_recalculation
AFTER INSERT OR UPDATE OF owner_id ON tricks
FOR EACH ROW EXECUTE FUNCTION enqueue_badge_recalculation();

CREATE OR REPLACE TRIGGER user_profile_badge_recalculation
AFTER INSERT OR UPDATE OF show_badges ON user_profile
FOR EACH ROW WHEN (NEW.show_badges)
EXECUTE FUNCTION enqueue_badge_recalculation();

CREATE OR REPLACE TRIGGER practice_session_badge_recalculation
AFTER INSERT OR UPDATE OF user_id, started_at, deleted_at, latitude, longitude ON practice_session
FOR EACH ROW EXECUTE FUNCTION enqueue_badge_recalculation();

CREATE OR REPLACE TRIGGER practice_log_badge_recalculation
AFTER INSERT OR UPDATE OF user_id, sum_value, max_value, duration_seconds, performed_at, deleted_at ON practice_log
FOR EACH ROW EXECUTE FUNCTION enqueue_badge_recalculation();

DELETE FROM earned_badge WHERE badge NOT IN (
    'first-catches', 'hundred-catches', 'thousand-catches', 'minute-run', 'hour-juggled', 'five-sessions', 'ten-days',
    'five-props', 'long-pattern', 'early-adopter', 'first-trick', 'first-list', 'first-goal', 'first-map-pin'
);
