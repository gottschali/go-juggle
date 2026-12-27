-- +goose Up
-- Sessions recorded by a watch or another app, in the Open Juggling Log
-- format (#142, doc/watch/contract.md), from a file or from a paired device.

ALTER TABLE practice_session
    -- The id the recorder gave the session, which it sends again with every
    -- repeat or later piece. A plan practised on the watch keeps its own id.
    ADD COLUMN recorder_session_id text,
    -- What recorded it, to show: "Juggle Watch, Fenix 7X Pro".
    ADD COLUMN recorder_device text,
    -- The wrist it was worn on, if it was and said so.
    ADD COLUMN recorder_wrist hand_side,
    -- The latest end the recorder sent. ended_at starts as the same, but the
    -- juggler may correct it, and a repeat must not undo that. NULL while the
    -- recorder has not said that the session is over: ended_at is then the end
    -- of the last run that came in, since such a session is never "active".
    ADD COLUMN recorder_ended_at timestamptz,
    -- "Send to watch" on a plan: when the juggler marked it, and when a watch
    -- last fetched it. That it asked is all we know, not that it arrived.
    ADD COLUMN watch_sent_at timestamptz,
    ADD COLUMN watch_fetched_at timestamptz;

-- Deleted sessions count too: what the juggler deleted stays deleted when it
-- is sent again.
CREATE UNIQUE INDEX practice_session_recorder_idx ON practice_session (user_id, recorder_session_id)
    WHERE recorder_session_id IS NOT NULL;

-- A run of a recorder that would be a new best counts for the mean and the
-- total, but not as a best until the juggler confirms it: a count from a
-- sensor may be off.
ALTER TABLE practice_log ADD COLUMN best_unconfirmed boolean NOT NULL DEFAULT false;

CREATE INDEX practice_log_best_unconfirmed_idx ON practice_log (user_id, trick_id)
    WHERE best_unconfirmed AND deleted_at IS NULL;

-- Every run a recorder sent, as it sent it. A run whose trick is known became
-- a practice log on arrival. The others wait here, in the session but of no
-- trick, until the juggler sorts them, so no best, goal or statistic sees them.
CREATE TABLE recorded_run (
    session_id   uuid NOT NULL REFERENCES practice_session (id) ON DELETE CASCADE,
    -- The recorder's number for the run, how a repeat is recognised. The row
    -- stays when the run was deleted, so that the repeat is skipped then too.
    n            bigint NOT NULL,
    performed_at timestamptz NOT NULL,
    -- What was measured. hand_catches is the count of the wrist wearing the
    -- watch; the log holds the total worked out from it.
    seconds      numeric,
    catches      integer,
    hand_catches integer,
    -- What was juggled, as the recorder put it.
    trick_ref    text,
    name         text,
    siteswap     text,
    props        smallint,
    prop_type    text,
    -- The log it became, if any.
    log_id       uuid REFERENCES practice_log (id) ON DELETE SET NULL,
    -- When it became a log or was thrown away. NULL is an unsorted run.
    settled_at   timestamptz,
    PRIMARY KEY (session_id, n),
    CONSTRAINT recorded_run_measured CHECK (num_nonnulls(seconds, catches, hand_catches) > 0)
);

CREATE INDEX recorded_run_log_id_idx ON recorded_run (log_id);
CREATE INDEX recorded_run_unsorted_idx ON recorded_run (session_id) WHERE settled_at IS NULL;

-- An unconfirmed best is no best.
CREATE OR REPLACE VIEW practice_reading AS
SELECT l.id, l.user_id, l.session_id, l.trick_id, l.metric, l.grain, l.attempts,
       l.sum_value, CASE WHEN NOT l.best_unconfirmed THEN l.max_value END AS max_value,
       l.min_value, l.performed_at, l.side, l.deleted_at,
       l.duration_seconds IS NULL AS alone, COALESCE(l.prop, t.prop) AS prop
FROM practice_log l
JOIN tricks t ON t.id = l.trick_id
UNION ALL
SELECT l.id, l.user_id, l.session_id, l.trick_id, 'duration'::metric, l.grain, l.attempts,
       l.duration_seconds,
       CASE WHEN l.grain = 'observation' AND NOT l.best_unconfirmed THEN l.duration_seconds END,
       CASE WHEN l.grain = 'observation' THEN l.duration_seconds END,
       l.performed_at, l.side, l.deleted_at, false, COALESCE(l.prop, t.prop)
FROM practice_log l
JOIN tricks t ON t.id = l.trick_id
WHERE l.duration_seconds IS NOT NULL;

CREATE OR REPLACE TRIGGER practice_log_badge_recalculation
AFTER INSERT OR UPDATE OF user_id, trick_id, prop, sum_value, max_value, duration_seconds, performed_at, deleted_at, best_unconfirmed ON practice_log
FOR EACH ROW EXECUTE FUNCTION enqueue_badge_recalculation();

-- The devices paired with an account (#142). A device's token opens the plan
-- and session routes for devices and nothing else, unlike a login session. It
-- lasts until the juggler removes the device or logs out everywhere.
CREATE TABLE device (
    id           uuid PRIMARY KEY,
    user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- What it called itself when it was paired; nobody checked it.
    name         text NOT NULL CONSTRAINT device_name_length CHECK (char_length(name) BETWEEN 1 AND 64),
    token_hash   bytea NOT NULL UNIQUE,
    created_at   timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz
);

CREATE INDEX device_user_id_idx ON device (user_id);

-- A pairing between the device's request and its token (RFC 8628): the device
-- polls with one code while the juggler types the other one in the browser.
-- Used once, and only for a few minutes.
CREATE TABLE device_pairing (
    device_code_hash bytea PRIMARY KEY,
    user_code        text NOT NULL UNIQUE,
    name             text NOT NULL CONSTRAINT device_pairing_name_length CHECK (char_length(name) BETWEEN 1 AND 64),
    -- Who allowed it; NULL until someone did.
    user_id          uuid REFERENCES users (id) ON DELETE CASCADE,
    refused          boolean NOT NULL DEFAULT false,
    expires_at       timestamptz NOT NULL
);

CREATE INDEX device_pairing_expires_at_idx ON device_pairing (expires_at);

-- +goose Down
DROP TABLE device_pairing;
DROP TABLE device;

CREATE OR REPLACE TRIGGER practice_log_badge_recalculation
AFTER INSERT OR UPDATE OF user_id, trick_id, prop, sum_value, max_value, duration_seconds, performed_at, deleted_at ON practice_log
FOR EACH ROW EXECUTE FUNCTION enqueue_badge_recalculation();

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

DROP TABLE recorded_run;
ALTER TABLE practice_log DROP COLUMN best_unconfirmed;
ALTER TABLE practice_session
    DROP COLUMN recorder_session_id,
    DROP COLUMN recorder_device,
    DROP COLUMN recorder_wrist,
    DROP COLUMN recorder_ended_at,
    DROP COLUMN watch_sent_at,
    DROP COLUMN watch_fetched_at;
