-- name: CreatePlanItem :one
INSERT INTO plan_item (id, session_id, position, kind, trick_id, note, metric, stat, comparator, target, side, alarm, created_at, created_by, updated_at, updated_by, prop, pyramid)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $13, $14, sqlc.narg(prop), sqlc.narg(pyramid))
RETURNING *;

-- name: GetPlanItem :one
SELECT * FROM plan_item WHERE id = $1 AND deleted_at IS NULL;

-- name: ListPlanItems :many
-- A session's plan in order. The tricks entries name are fetched in one
-- go with ListTricksByIDs: a LEFT JOIN here would embed a half-empty
-- trick row for every note and unfilled review slot.
SELECT * FROM plan_item
WHERE session_id = $1 AND deleted_at IS NULL
ORDER BY position;

-- name: ListPlanItemsForSessions :many
-- The plans of several sessions at once, for listing plans without a
-- query per row.
SELECT * FROM plan_item
WHERE session_id = ANY(sqlc.arg(session_ids)::uuid[]) AND deleted_at IS NULL
ORDER BY session_id, position;

-- name: LockPracticeSessionForLog :one
-- Determine whether the session is still active while saving a log.
SELECT * FROM practice_session
WHERE id = $1 AND user_id = $2 AND status <> 'planned' AND deleted_at IS NULL
FOR NO KEY UPDATE;

-- name: PlanContainsTrick :one
SELECT EXISTS (
    SELECT 1 FROM plan_item WHERE session_id = $1 AND trick_id = $2 AND deleted_at IS NULL
);

-- name: LastPlanItemPosition :one
-- The last live position in a session's plan, for appending.
SELECT position FROM plan_item
WHERE session_id = $1 AND deleted_at IS NULL
ORDER BY position DESC
LIMIT 1;

-- name: UpdatePlanItem :one
-- Edits what an entry asks for: its note, and its criterion override
-- (all four override columns move together, NULL meaning "use the
-- trick's criterion").
UPDATE plan_item
SET note = $2, metric = $3, stat = $4, comparator = $5, target = $6, side = $7, alarm = $8, prop = sqlc.narg(prop),
    updated_at = $9, updated_by = $10
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SetPlanItemPyramid :one
-- Sets up an entry's pyramid, or with NULL takes it away.
UPDATE plan_item
SET pyramid = sqlc.narg(pyramid), updated_at = sqlc.arg(updated_at), updated_by = sqlc.arg(updated_by)
WHERE id = sqlc.arg(id) AND deleted_at IS NULL
RETURNING *;

-- name: MovePlanItem :one
UPDATE plan_item SET position = $2, updated_at = $3, updated_by = $4
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SetPlanItemState :one
-- Ticks an entry off or sets it aside. Trick entries normally derive
-- their doneness from the session's logs; this is the manual path.
UPDATE plan_item
SET completed_at = sqlc.narg(completed_at), skipped_at = sqlc.narg(skipped_at),
    updated_at = sqlc.arg(updated_at), updated_by = sqlc.arg(updated_by)
WHERE id = sqlc.arg(id) AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeletePlanItem :exec
UPDATE plan_item SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3
WHERE id = $1 AND deleted_at IS NULL;

-- name: CarryPlanItemsForward :many
-- Moves entries to another session (the "Up next" plan, when a session
-- ends with work left over). Which entries are unfinished is decided by
-- the caller, not here: a trick entry's doneness comes from the
-- session's logs, which this table cannot see.
UPDATE plan_item
SET session_id = sqlc.arg(to_session_id), updated_at = sqlc.arg(updated_at), updated_by = sqlc.arg(updated_by)
WHERE session_id = sqlc.arg(from_session_id) AND deleted_at IS NULL
  AND id = ANY(sqlc.arg(ids)::uuid[])
RETURNING *;

-- name: ResolveReviewSlot :one
-- Fills a review slot with the trick the scheduler chose. The entry
-- becomes an ordinary trick entry, which is what plan_item_trick_kind
-- asks for and what lets the filled slot be edited like any other.
-- Only a slot still waiting matches, so a second fill cannot overwrite
-- the first.
UPDATE plan_item
SET kind = 'trick', trick_id = sqlc.arg(trick_id),
    updated_at = sqlc.arg(updated_at), updated_by = sqlc.arg(updated_by)
WHERE id = sqlc.arg(id) AND kind = 'review_slot' AND deleted_at IS NULL
RETURNING *;
