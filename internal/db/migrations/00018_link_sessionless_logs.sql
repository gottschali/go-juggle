-- +goose Up
-- The quick-log forms on a trick's page and in the practice suggestions
-- left out the running session, so logs made during a session were saved
-- without one. Link each such log to its user's session it was made in,
-- or within an hour of: the closest one, the latest on a tie. Only
-- observations, and only where the session holds no summary for the same
-- trick and metric (practice_log_guard forbids mixing them).
UPDATE practice_log pl
SET session_id = m.session_id
FROM (
    SELECT DISTINCT ON (l.id) l.id AS log_id, ps.id AS session_id
    FROM practice_log l
    JOIN practice_session ps ON ps.user_id = l.user_id AND ps.deleted_at IS NULL
    WHERE l.session_id IS NULL
      AND l.deleted_at IS NULL
      AND l.grain = 'observation'
      AND l.performed_at >= ps.started_at - interval '1 hour'
      AND l.performed_at <= COALESCE(ps.ended_at, now()) + interval '1 hour'
      AND NOT EXISTS (
          SELECT 1 FROM practice_log s
          WHERE s.session_id = ps.id AND s.trick_id = l.trick_id AND s.metric = l.metric
            AND s.grain = 'summary' AND s.deleted_at IS NULL
      )
    ORDER BY l.id,
        GREATEST(ps.started_at - l.performed_at, l.performed_at - COALESCE(ps.ended_at, now()), interval '0'),
        ps.started_at DESC
) m
WHERE pl.id = m.log_id;

-- +goose Down
-- Which logs were linked isn't recorded, and the links are right either
-- way, so there is nothing to undo.
SELECT 1;
