-- +goose Up
ALTER TABLE tricks ADD COLUMN merged_into_id uuid REFERENCES tricks (id) ON DELETE SET NULL;
ALTER TABLE tricks ADD CONSTRAINT tricks_merge_redirect_check
    CHECK (merged_into_id IS NULL OR (deleted_at IS NOT NULL AND merged_into_id <> id));
CREATE INDEX tricks_merged_into_idx ON tricks (merged_into_id) WHERE merged_into_id IS NOT NULL;

-- A standalone session has no session ID, so the log guard must include
-- the user when checking summaries on tricks shared across accounts.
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

-- +goose Down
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
    WHERE session_id IS NOT DISTINCT FROM NEW.session_id
      AND trick_id = NEW.trick_id
      AND metric = NEW.metric
      AND deleted_at IS NULL
      AND id <> NEW.id
      AND (grain = 'summary' OR NEW.grain = 'summary')
    LIMIT 1;

    IF conflict_exists THEN
        RAISE EXCEPTION 'practice_log: a conflicting % row already exists for this (session_id, trick_id, metric); observations and summaries (or two summaries) cannot coexist for the same key',
            (SELECT grain FROM practice_log
             WHERE session_id IS NOT DISTINCT FROM NEW.session_id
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

DROP INDEX tricks_merged_into_idx;
ALTER TABLE tricks DROP CONSTRAINT tricks_merge_redirect_check, DROP COLUMN merged_into_id;
