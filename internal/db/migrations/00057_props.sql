-- +goose Up
-- What a trick is juggled with (#278, doc/adr/0014). One trick serves every
-- prop: a trick may name the prop it is done with, a log the prop it was
-- juggled with, and either may say nothing. The kinds are the web app's
-- (apps/web/src/lib/props.ts); anything else is 'other'.
CREATE TYPE prop_kind AS ENUM (
    'balls', 'clubs', 'rings', 'diabolo', 'poi', 'hoop', 'bounce', 'plates', 'other'
);

ALTER TABLE tricks ADD COLUMN prop prop_kind;
ALTER TABLE practice_log ADD COLUMN prop prop_kind;

-- A target names a prop the way it names a hand: with one, only the logs
-- that count as that prop count towards it; without one, every log of
-- the trick does. A bar may name one too, but stays one per trick.
ALTER TABLE goal ADD COLUMN prop prop_kind;
ALTER TABLE practice_criterion ADD COLUMN prop prop_kind;
ALTER TABLE plan_item ADD COLUMN prop prop_kind;
ALTER TABLE practice_template_item ADD COLUMN prop prop_kind;

-- Until now a juggler could only say it with a tag of their own on the
-- trick, which the profile's prop mix read. A log whose juggler tagged its
-- trick with exactly one of them takes that prop; the tags stay.
UPDATE practice_log l
SET prop = (
    SELECT MIN(lower(g.name))::prop_kind
    FROM trick_tags tt JOIN tags g ON g.id = tt.tag_id
    WHERE tt.trick_id = l.trick_id AND (tt.tagged_by = l.user_id OR g.is_fixed)
      AND g.deleted_at IS NULL AND (g.owner_id = l.user_id OR g.owner_id IS NULL)
      AND lower(g.name) IN ('balls', 'clubs', 'rings')
    HAVING COUNT(DISTINCT lower(g.name)) = 1
);

-- A session holds one summary per trick, metric and prop: balls and clubs
-- of the same trick are two summaries. The comparison is on the log's own
-- prop, not the trick's; two that name none are the same key, which takes
-- an index of their own (NULLS NOT DISTINCT would also tie the summaries
-- that belong to no session together).
DROP INDEX practice_log_summary_unique_idx;
CREATE UNIQUE INDEX practice_log_summary_unique_idx ON practice_log (session_id, trick_id, metric, prop)
    WHERE grain = 'summary' AND deleted_at IS NULL;
CREATE UNIQUE INDEX practice_log_summary_no_prop_unique_idx ON practice_log (session_id, trick_id, metric)
    WHERE grain = 'summary' AND deleted_at IS NULL AND prop IS NULL;

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION practice_log_guard() RETURNS trigger AS $$
DECLARE
    session_owner uuid;
    conflict_exists boolean;
BEGIN
    IF NEW.session_id IS NOT NULL THEN
        SELECT user_id INTO session_owner FROM practice_session WHERE id = NEW.session_id;
        IF session_owner IS DISTINCT FROM NEW.user_id THEN
            RAISE EXCEPTION 'practice_log.user_id (%) does not match practice_session.user_id (%) for session %',
                NEW.user_id, session_owner, NEW.session_id;
        END IF;
    END IF;

    SELECT true INTO conflict_exists
    FROM practice_log
    WHERE user_id = NEW.user_id
      AND session_id IS NOT DISTINCT FROM NEW.session_id
      AND trick_id = NEW.trick_id
      AND metric = NEW.metric
      AND prop IS NOT DISTINCT FROM NEW.prop
      AND deleted_at IS NULL
      AND id <> NEW.id
      AND (grain = 'summary' OR NEW.grain = 'summary')
    LIMIT 1;

    IF conflict_exists THEN
        RAISE EXCEPTION 'practice_log: a conflicting % row already exists for this (session_id, trick_id, metric, prop); observations and summaries (or two summaries) cannot coexist for the same key',
            (SELECT grain FROM practice_log
             WHERE user_id = NEW.user_id
               AND session_id IS NOT DISTINCT FROM NEW.session_id
               AND trick_id = NEW.trick_id AND metric = NEW.metric
               AND prop IS NOT DISTINCT FROM NEW.prop
               AND deleted_at IS NULL AND id <> NEW.id
               AND (grain = 'summary' OR NEW.grain = 'summary')
             LIMIT 1)
            USING ERRCODE = 'unique_violation', CONSTRAINT = 'practice_log_grain_conflict';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
-- +goose StatementEnd

-- prop is what a reading counts as: the log's own prop, else its trick's,
-- else none. Stats, records and goals group by it and never repeat the rule.
CREATE OR REPLACE VIEW practice_reading AS
SELECT l.id, l.user_id, l.session_id, l.trick_id, l.metric, l.grain, l.attempts,
       l.sum_value, l.max_value, l.min_value, l.performed_at, l.side, l.deleted_at,
       l.duration_seconds IS NULL AS alone, COALESCE(l.prop, t.prop) AS prop
FROM practice_log l
JOIN tricks t ON t.id = l.trick_id
UNION ALL
SELECT l.id, l.user_id, l.session_id, l.trick_id, 'duration'::metric, l.grain, l.attempts,
       l.duration_seconds,
       CASE WHEN l.grain = 'observation' THEN l.duration_seconds END,
       CASE WHEN l.grain = 'observation' THEN l.duration_seconds END,
       l.performed_at, l.side, l.deleted_at, false, COALESCE(l.prop, t.prop)
FROM practice_log l
JOIN tricks t ON t.id = l.trick_id
WHERE l.duration_seconds IS NOT NULL;

-- +goose Down
DROP VIEW practice_reading;
CREATE VIEW practice_reading AS
SELECT id, user_id, session_id, trick_id, metric, grain, attempts,
       sum_value, max_value, min_value, performed_at, side, deleted_at,
       duration_seconds IS NULL AS alone
FROM practice_log
UNION ALL
SELECT id, user_id, session_id, trick_id, 'duration'::metric, grain, attempts,
       duration_seconds,
       CASE WHEN grain = 'observation' THEN duration_seconds END,
       CASE WHEN grain = 'observation' THEN duration_seconds END,
       performed_at, side, deleted_at, false
FROM practice_log
WHERE duration_seconds IS NOT NULL;

-- Refuse to merge summaries of different props back into one key.
-- +goose StatementBegin
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM practice_log
        WHERE grain = 'summary' AND deleted_at IS NULL
        GROUP BY user_id, session_id, trick_id, metric
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION 'Cannot roll back while a session holds summaries of one trick for several props';
    END IF;
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION practice_log_guard() RETURNS trigger AS $$
DECLARE
    session_owner uuid;
    conflict_exists boolean;
BEGIN
    IF NEW.session_id IS NOT NULL THEN
        SELECT user_id INTO session_owner FROM practice_session WHERE id = NEW.session_id;
        IF session_owner IS DISTINCT FROM NEW.user_id THEN
            RAISE EXCEPTION 'practice_log.user_id (%) does not match practice_session.user_id (%) for session %',
                NEW.user_id, session_owner, NEW.session_id;
        END IF;
    END IF;

    SELECT true INTO conflict_exists
    FROM practice_log
    WHERE user_id = NEW.user_id
      AND session_id IS NOT DISTINCT FROM NEW.session_id
      AND trick_id = NEW.trick_id
      AND metric = NEW.metric
      AND deleted_at IS NULL
      AND id <> NEW.id
      AND (grain = 'summary' OR NEW.grain = 'summary')
    LIMIT 1;

    IF conflict_exists THEN
        RAISE EXCEPTION 'practice_log: a conflicting % row already exists for this (session_id, trick_id, metric); observations and summaries (or two summaries) cannot coexist for the same key',
            (SELECT grain FROM practice_log
             WHERE user_id = NEW.user_id
               AND session_id IS NOT DISTINCT FROM NEW.session_id
               AND trick_id = NEW.trick_id AND metric = NEW.metric
               AND deleted_at IS NULL AND id <> NEW.id
               AND (grain = 'summary' OR NEW.grain = 'summary')
             LIMIT 1)
            USING ERRCODE = 'unique_violation', CONSTRAINT = 'practice_log_grain_conflict';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
-- +goose StatementEnd

DROP INDEX practice_log_summary_no_prop_unique_idx;
DROP INDEX practice_log_summary_unique_idx;
CREATE UNIQUE INDEX practice_log_summary_unique_idx ON practice_log (session_id, trick_id, metric)
    WHERE grain = 'summary' AND deleted_at IS NULL;

ALTER TABLE practice_template_item DROP COLUMN prop;
ALTER TABLE plan_item DROP COLUMN prop;
ALTER TABLE practice_criterion DROP COLUMN prop;
ALTER TABLE goal DROP COLUMN prop;
ALTER TABLE practice_log DROP COLUMN prop;
ALTER TABLE tricks DROP COLUMN prop;
DROP TYPE prop_kind;
