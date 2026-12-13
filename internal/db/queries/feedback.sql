-- name: CreateFeedback :one
INSERT INTO feedback (id, user_id, email, message, page, user_agent, created_at, trick_id)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
RETURNING *;

-- name: AdminListFeedback :many
-- Feedback newest first, the open ones only unless include_resolved, with
-- the sender's account where there is one.
SELECT f.id, f.email, f.message, f.page, f.user_agent, f.created_at, f.resolved_at, f.trick_id,
    u.username, u.email AS user_email
FROM feedback f
LEFT JOIN users u ON u.id = f.user_id
WHERE sqlc.arg(include_resolved)::bool OR f.resolved_at IS NULL
ORDER BY f.created_at DESC
LIMIT sqlc.arg(row_limit);

-- name: SetFeedbackResolved :execrows
UPDATE feedback SET resolved_at = $2 WHERE id = $1;

-- name: LockReportableTrick :one
SELECT id FROM tricks WHERE id = $1 AND visibility = 'public' AND deleted_at IS NULL FOR SHARE;
