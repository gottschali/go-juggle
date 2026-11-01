-- +goose Up
-- News the admins write for everyone using the app (#225): a new feature,
-- planned downtime. Each shows in the header's notifications from its
-- publish time until it expires or the reader dismisses it.
CREATE TABLE announcement (
    id         uuid PRIMARY KEY,
    title      text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
    body       text NOT NULL CHECK (length(body) <= 2000),
    -- Where "Read more" goes: a path in the app (/changelog) or an
    -- http(s) URL. None for an announcement that says it all.
    link       text CHECK (length(link) <= 500),
    -- Written ahead of time, it stays hidden until then.
    publish_at timestamptz NOT NULL,
    expires_at timestamptz CHECK (expires_at > publish_at),
    -- The admin who wrote it. Kept when the account goes.
    created_by uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL
);

CREATE INDEX announcement_publish_idx ON announcement (publish_at DESC);

-- Who has dismissed which announcement, so it stays dismissed on every
-- device they sign in on. A visitor without an account keeps theirs in
-- the browser.
CREATE TABLE announcement_dismissal (
    user_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    announcement_id uuid NOT NULL REFERENCES announcement (id) ON DELETE CASCADE,
    dismissed_at    timestamptz NOT NULL,
    PRIMARY KEY (user_id, announcement_id)
);

-- +goose Down
DROP TABLE announcement_dismissal;
DROP TABLE announcement;
