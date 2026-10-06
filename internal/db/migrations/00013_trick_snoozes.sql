-- +goose Up
-- A trick the user snoozed in their practice suggestions ("haven't
-- practiced in a while") stays out of them until `until`. Personal, like
-- trick_notes: one row per (user, trick); snoozing again moves `until`.
CREATE TABLE trick_snoozes (
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    trick_id   uuid NOT NULL REFERENCES tricks (id) ON DELETE CASCADE,
    until      timestamptz NOT NULL,
    created_at timestamptz NOT NULL,
    PRIMARY KEY (user_id, trick_id)
);

CREATE INDEX trick_snoozes_trick_id_idx ON trick_snoozes (trick_id);

-- How long a snooze lasts, in days: a month by default.
ALTER TABLE user_settings
    ADD COLUMN snooze_days integer NOT NULL DEFAULT 30 CHECK (snooze_days BETWEEN 1 AND 365);

-- +goose Down
ALTER TABLE user_settings DROP COLUMN snooze_days;
DROP TABLE trick_snoozes;
