-- name: AccountUsage :one
SELECT tricks, logs FROM account_usage WHERE user_id = $1;

-- name: LockAccountUsage :one
-- Creates the counters of an account that has stored nothing yet, then holds
-- them until commit so concurrent writers of one account queue up.
INSERT INTO account_usage (user_id) VALUES ($1)
ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
RETURNING tricks, logs;

-- name: LockFeedbackSender :exec
SELECT id FROM users WHERE id = $1 FOR NO KEY UPDATE;

-- name: FeedbackWindowBoundary :one
-- The Nth most recent submission expires when a full window has passed.
SELECT created_at FROM feedback
WHERE user_id = $1 AND created_at > sqlc.arg(since)
ORDER BY created_at DESC OFFSET sqlc.arg(skip_rows)::int LIMIT 1;
