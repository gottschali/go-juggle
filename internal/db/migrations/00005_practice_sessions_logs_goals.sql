-- +goose Up
CREATE TYPE metric AS ENUM ('catches', 'duration', 'qualify');
CREATE TYPE grain AS ENUM ('observation', 'summary');
CREATE TYPE goal_stat AS ENUM ('best', 'mean', 'consistency', 'total');
CREATE TYPE comparator AS ENUM ('gte', 'lte');

CREATE TABLE practice_session (
    id         uuid PRIMARY KEY,
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- Client-set, like #75's updated_at convention: the app works offline
    -- and a session's start time is whatever the client's clock says.
    started_at timestamptz NOT NULL,
    ended_at   timestamptz,
    location   text,
    note       text,
    created_at timestamptz NOT NULL,
    created_by uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    updated_at timestamptz NOT NULL,
    updated_by uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    deleted_at timestamptz,
    deleted_by uuid REFERENCES users (id) ON DELETE CASCADE,
    CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

CREATE INDEX practice_session_user_id_idx ON practice_session (user_id);

-- Hybrid grain: a log row is one tuple regardless of how it was entered.
-- attempts (n), optional sum_value/max_value/min_value, optional
-- successes. An observation is the n=1 case; a summary is n=N with
-- pre-aggregated values. Stats fold the same columns either way --
-- best=MAX(max_value), mean=SUM(sum_value)/SUM(attempts),
-- consistency=SUM(successes)/SUM(attempts) -- all associative, so rollups
-- mix observations and summaries with no branching. Never store avg.
CREATE TABLE practice_log (
    id           uuid PRIMARY KEY,
    -- Denormalized copy of practice_session.user_id (kept in sync by the
    -- guard trigger below) so per-user/per-trick stats skip the session
    -- join.
    user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    session_id   uuid REFERENCES practice_session (id) ON DELETE CASCADE,
    trick_id     uuid NOT NULL REFERENCES tricks (id) ON DELETE CASCADE,
    metric       metric NOT NULL,
    grain        grain NOT NULL,
    attempts     integer NOT NULL,
    sum_value    numeric,
    max_value    numeric,
    min_value    numeric,
    successes    integer,
    -- Always client-supplied, same reasoning as practice_session.started_at
    -- -- no now() default.
    performed_at timestamptz NOT NULL,
    created_at   timestamptz NOT NULL,
    created_by   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    updated_at   timestamptz NOT NULL,
    updated_by   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    deleted_at   timestamptz,
    deleted_by   uuid REFERENCES users (id) ON DELETE CASCADE,
    CHECK (attempts >= 1),
    CHECK (successes IS NULL OR successes <= attempts),
    -- An observation is always a single attempt; a summary is the only
    -- grain allowed to roll up more than one.
    CHECK (grain <> 'observation' OR attempts = 1),
    -- qualify is pass/fail (a "qualifying run" of catches, threshold
    -- depending on prop count), so it's the only metric that records
    -- successes; catches/duration stay raw counts/durations.
    CHECK ((metric = 'qualify') = (successes IS NOT NULL)),
    CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

CREATE INDEX practice_log_user_trick_idx ON practice_log (user_id, trick_id);
CREATE INDEX practice_log_session_id_idx ON practice_log (session_id);
CREATE INDEX practice_log_trick_id_idx ON practice_log (trick_id);

-- Fast-path guard for the common (non-NULL session_id) case: at most one
-- summary row per (session_id, trick_id, metric). This alone doesn't cover
-- session_id IS NULL (a plain/partial unique index treats NULLs as
-- distinct, so it can't catch two standalone summaries for the same
-- trick+metric) -- the trigger below is the complete guard; this index is
-- just the indexed fast path plus a belt-and-suspenders constraint.
CREATE UNIQUE INDEX practice_log_summary_unique_idx ON practice_log (session_id, trick_id, metric) WHERE grain = 'summary' AND deleted_at IS NULL;

-- +goose StatementBegin
-- practice_log_guard does two checks in one pass, both flagged in #87 as
-- needing "a trigger (or app invariant)":
--
--  1. No mixed grain: many observations may legitimately share a
--     (session_id, trick_id, metric) key, but none may coexist with a
--     summary for that key, and two summaries for the same key can't
--     coexist either (closing the NULL-session_id gap the unique index
--     above leaves open). This is asymmetric, so a plain or exclusion
--     constraint can't express it -- hence a trigger.
--  2. Denorm agreement: practice_log.user_id must equal
--     practice_session.user_id whenever session_id is set.
CREATE FUNCTION practice_log_guard() RETURNS trigger AS $$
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
             LIMIT 1);
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
-- +goose StatementEnd

CREATE TRIGGER practice_log_guard_trigger
    BEFORE INSERT OR UPDATE ON practice_log
    FOR EACH ROW EXECUTE FUNCTION practice_log_guard();

CREATE TABLE goal (
    id              uuid PRIMARY KEY,
    user_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    trick_id        uuid NOT NULL REFERENCES tricks (id) ON DELETE CASCADE,
    metric          metric NOT NULL,
    stat            goal_stat NOT NULL,
    -- Direction isn't derivable from stat alone -- best/mean/consistency/
    -- total are almost always "higher is better" today, but this keeps
    -- achievement a single generic `stat_value <comparator> target` check
    -- instead of hardcoding gte per stat.
    comparator      comparator NOT NULL,
    target          numeric NOT NULL,
    -- NULL means all-time.
    window_sessions integer,
    deadline        timestamptz,
    achieved_at     timestamptz,
    created_at      timestamptz NOT NULL,
    created_by      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    updated_at      timestamptz NOT NULL,
    updated_by      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    deleted_at      timestamptz,
    deleted_by      uuid REFERENCES users (id) ON DELETE CASCADE,
    -- consistency is only meaningful for pass/fail (qualify) attempts.
    CHECK ((stat = 'consistency') = (metric = 'qualify')),
    CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

CREATE INDEX goal_user_id_idx ON goal (user_id);
CREATE INDEX goal_trick_id_idx ON goal (trick_id);

-- +goose Down
DROP TABLE goal;
DROP TRIGGER practice_log_guard_trigger ON practice_log;
DROP FUNCTION practice_log_guard();
DROP TABLE practice_log;
DROP TABLE practice_session;
DROP TYPE comparator;
DROP TYPE goal_stat;
DROP TYPE grain;
DROP TYPE metric;
