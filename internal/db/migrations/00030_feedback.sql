-- +goose Up
-- Feedback sent from the app (#98): anyone may write, signed in or not;
-- admins read it on the admin page and mark it resolved once handled.
-- There's no email sending yet, so this table is where it arrives.
CREATE TABLE feedback (
    id          uuid PRIMARY KEY,
    -- The account that sent it, if signed in. Kept when the account goes,
    -- since the message may still matter.
    user_id     uuid REFERENCES users (id) ON DELETE SET NULL,
    -- Where to answer a visitor without an account, if they gave it. A
    -- signed-in sender is answered at their account's address.
    email       text CHECK (length(email) <= 320),
    message     text NOT NULL CHECK (length(message) BETWEEN 1 AND 5000),
    -- The app page it was sent from (/help), to know what it is about.
    page        text NOT NULL CHECK (length(page) <= 500),
    user_agent  text NOT NULL CHECK (length(user_agent) <= 500),
    created_at  timestamptz NOT NULL,
    resolved_at timestamptz
);

-- The admin page lists the open ones, newest first.
CREATE INDEX feedback_open_idx ON feedback (created_at DESC) WHERE resolved_at IS NULL;

-- +goose Down
DROP TABLE feedback;
