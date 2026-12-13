-- name: GetTrickReview :one
SELECT * FROM trick_review WHERE user_id = $1 AND trick_id = $2;

-- name: ListTrickReviewsForTricks :many
SELECT * FROM trick_review
WHERE user_id = sqlc.arg(user_id) AND trick_id = ANY(sqlc.arg(trick_ids)::uuid[]);

-- name: ScheduleTrickReview :one
-- Writes the schedule a grade produced. Creates the row on first grade.
INSERT INTO trick_review (user_id, trick_id, due_at, interval_days, ease, lapses, last_reviewed_at, created_at, updated_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)
ON CONFLICT (user_id, trick_id) DO UPDATE
    SET due_at = excluded.due_at, interval_days = excluded.interval_days, ease = excluded.ease,
        lapses = excluded.lapses, last_reviewed_at = excluded.last_reviewed_at,
        updated_at = excluded.updated_at
RETURNING *;

-- name: SnoozeTrick :one
-- A snooze is a due-date push, nothing else: an ungraded row is created
-- with just a due date, and a graded trick keeps its interval and ease.
INSERT INTO trick_review (user_id, trick_id, due_at, created_at, updated_at)
VALUES ($1, $2, $3, $4, $4)
ON CONFLICT (user_id, trick_id) DO UPDATE
    SET due_at = excluded.due_at, updated_at = excluded.updated_at
RETURNING *;

-- name: UnsnoozeTrick :exec
-- Undoing a snooze on a trick with no schedule removes the row; a graded
-- trick falls back to the due date its last grade set.
DELETE FROM trick_review WHERE user_id = $1 AND trick_id = $2 AND interval_days IS NULL;

-- name: RestoreTrickReviewDue :exec
UPDATE trick_review
SET due_at = last_reviewed_at + make_interval(days => interval_days), updated_at = sqlc.arg(updated_at)
WHERE user_id = $1 AND trick_id = $2 AND interval_days IS NOT NULL AND last_reviewed_at IS NOT NULL;

-- name: SetTrickReviewOptedOut :one
INSERT INTO trick_review (user_id, trick_id, due_at, opted_out, created_at, updated_at)
VALUES (sqlc.arg(user_id), sqlc.arg(trick_id), sqlc.arg(due_at), sqlc.arg(opted_out), sqlc.arg(now), sqlc.arg(now))
ON CONFLICT (user_id, trick_id) DO UPDATE
    SET opted_out = sqlc.arg(opted_out), updated_at = sqlc.arg(now)
RETURNING *;

-- name: DueTricksForReview :many
-- Tricks with a real schedule that are due: the first tier of the
-- practice suggestions. Ungraded rows (snoozes) are not a schedule, so
-- they stay with the staleness tier in LeastRecentlyPracticedTricks.
SELECT sqlc.embed(t), r.due_at, r.interval_days, r.ease, r.lapses, r.last_reviewed_at
FROM trick_review r
JOIN tricks t ON t.id = r.trick_id AND t.deleted_at IS NULL
WHERE r.user_id = sqlc.arg(user_id)
  AND NOT EXISTS (
    SELECT 1 FROM trick_library l
    WHERE l.user_id = r.user_id AND l.trick_id = r.trick_id AND l.archived_at IS NOT NULL
  )
  AND NOT r.opted_out
  AND r.interval_days IS NOT NULL
  AND r.due_at <= sqlc.arg(at)
ORDER BY r.due_at, t.difficulty NULLS LAST, t.num_props NULLS LAST
LIMIT sqlc.arg(row_limit);

-- name: CountDueTricksForReview :one
-- How many tricks DueTricksForReview would list without a limit: the
-- number on the app icon's badge (#104).
SELECT COUNT(*)::bigint
FROM trick_review r
JOIN tricks t ON t.id = r.trick_id AND t.deleted_at IS NULL
WHERE r.user_id = sqlc.arg(user_id)
  AND NOT EXISTS (
    SELECT 1 FROM trick_library l
    WHERE l.user_id = r.user_id AND l.trick_id = r.trick_id AND l.archived_at IS NOT NULL
  )
  AND NOT r.opted_out
  AND r.interval_days IS NOT NULL
  AND r.due_at <= sqlc.arg(at);

-- name: CreateTrickReviewEvent :one
INSERT INTO trick_review_event (id, user_id, trick_id, graded_at, grade, source, log_id, session_id, achieved, target, interval_days_after, ease_after, due_at_after, created_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
RETURNING *;

-- name: ListTrickReviewEvents :many
SELECT * FROM trick_review_event
WHERE user_id = $1 AND trick_id = $2
ORDER BY graded_at DESC
LIMIT $3;

-- name: CountTrickReviewEvents :one
SELECT COUNT(*)::bigint FROM trick_review_event WHERE user_id = $1 AND trick_id = $2;

-- name: GradedTricksForSession :many
-- Which tricks a session has already produced grades for, so grading it
-- twice is a no-op instead of a second push of every interval.
SELECT DISTINCT trick_id FROM trick_review_event
WHERE user_id = $1 AND session_id = $2;
