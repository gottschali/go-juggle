-- +goose Up
-- A session's times are editable after the fact, so the database keeps
-- them sane: it starts before it ends, lasts at most a day, and neither
-- end lies in the future.

-- Bring existing rows in line first: nothing in the future, a positive
-- length, at most a day.
UPDATE practice_session SET started_at = now() WHERE started_at > now();
UPDATE practice_session SET ended_at = now() WHERE ended_at > now();
UPDATE practice_session SET ended_at = started_at + interval '1 second' WHERE ended_at <= started_at;
UPDATE practice_session SET ended_at = started_at + interval '1 day' WHERE ended_at > started_at + interval '1 day';

ALTER TABLE practice_session
    ADD CONSTRAINT practice_session_ends_after_start CHECK (ended_at > started_at),
    ADD CONSTRAINT practice_session_at_most_a_day CHECK (ended_at <= started_at + interval '1 day');

-- "Not in the future" depends on the clock, which a CHECK constraint must
-- not, so a trigger checks it whenever the times are written. A minute of
-- slack absorbs a client clock running slightly ahead (the times are
-- client-set). Raised as a check_violation, like the constraints above.
-- +goose StatementBegin
CREATE FUNCTION practice_session_times_guard() RETURNS trigger AS $$
BEGIN
    IF NEW.started_at > now() + interval '1 minute' THEN
        RAISE EXCEPTION 'a practice session cannot start in the future' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.ended_at > now() + interval '1 minute' THEN
        RAISE EXCEPTION 'a practice session cannot end in the future' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
-- +goose StatementEnd

CREATE TRIGGER practice_session_times_guard_trigger
    BEFORE INSERT OR UPDATE OF started_at, ended_at ON practice_session
    FOR EACH ROW EXECUTE FUNCTION practice_session_times_guard();

-- +goose Down
DROP TRIGGER practice_session_times_guard_trigger ON practice_session;
DROP FUNCTION practice_session_times_guard();
ALTER TABLE practice_session
    DROP CONSTRAINT practice_session_at_most_a_day,
    DROP CONSTRAINT practice_session_ends_after_start;
