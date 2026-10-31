-- +goose Up
-- Web push (#224): the browsers a user turned notifications on in, and
-- when to remind them.
CREATE TABLE push_subscription (
    id           uuid PRIMARY KEY,
    user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- The push service's URL for this browser: what a browser sends again
    -- to renew or drop its subscription. A push service answering 404 or
    -- 410 for it means it is gone, and the row with it.
    endpoint     text NOT NULL UNIQUE CHECK (length(endpoint) <= 2048),
    -- The browser's keys the payload is encrypted for (base64url).
    p256dh       text NOT NULL CHECK (length(p256dh) <= 200),
    auth         text NOT NULL CHECK (length(auth) <= 100),
    created_at   timestamptz NOT NULL,
    -- When the browser last sent it, on each visit to the app.
    last_seen_at timestamptz NOT NULL
);

CREATE INDEX push_subscription_user_idx ON push_subscription (user_id);

ALTER TABLE user_settings
    -- A daily push at reminder_hour: tricks newly due for review, or (with
    -- practice_reminders) a day without practice yet. Off by default.
    ADD COLUMN push_reminders boolean NOT NULL DEFAULT false,
    -- The hour of the day, in time_zone, the reminder is sent at: the one
    -- push a day, so nothing arrives at night.
    ADD COLUMN reminder_hour smallint NOT NULL DEFAULT 18 CHECK (reminder_hour BETWEEN 0 AND 23),
    -- The user's IANA time zone, which the app sends from the browser.
    ADD COLUMN time_zone text NOT NULL DEFAULT 'UTC' CHECK (length(time_zone) <= 64),
    -- Push the admins' announcements too.
    ADD COLUMN push_announcements boolean NOT NULL DEFAULT true,
    -- When the last reminder was pushed: only tricks due since then make
    -- a new one, so a trick that stays due does not remind every day.
    ADD COLUMN reminded_at timestamptz;

-- When an announcement was pushed to everyone's browsers: each is pushed
-- once, when it is published. Those published before push existed are
-- not pushed.
ALTER TABLE announcement ADD COLUMN pushed_at timestamptz;
UPDATE announcement SET pushed_at = publish_at WHERE publish_at <= now();

-- +goose Down
ALTER TABLE announcement DROP COLUMN pushed_at;
ALTER TABLE user_settings
    DROP COLUMN push_reminders,
    DROP COLUMN reminder_hour,
    DROP COLUMN time_zone,
    DROP COLUMN push_announcements,
    DROP COLUMN reminded_at;
DROP TABLE push_subscription;
