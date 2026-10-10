-- Moving everything that hangs off a trick (source) onto another (target),
-- for TrickService.Merge. Each query keeps the target's unique keys intact:
-- what the target already has stays, the source's copy is dropped.

-- name: CopyTrickTagsTo :exec
INSERT INTO trick_tags (trick_id, tag_id, tagged_by, created_at)
SELECT sqlc.arg(target)::uuid, tag_id, tagged_by, created_at
FROM trick_tags
WHERE trick_id = sqlc.arg(source)::uuid
ON CONFLICT (trick_id, tag_id, tagged_by) DO NOTHING;

-- name: DeleteTrickTagsOf :exec
DELETE FROM trick_tags WHERE trick_id = $1;

-- name: MoveTrickLinks :exec
-- The source's links the target doesn't have; DeleteTrickLinksOf drops the
-- rest.
UPDATE trick_links l
SET trick_id = sqlc.arg(target)::uuid
WHERE l.trick_id = sqlc.arg(source)::uuid
  AND NOT EXISTS (
      SELECT 1 FROM trick_links o
      WHERE o.trick_id = sqlc.arg(target)::uuid AND o.kind = l.kind AND o.url = l.url
  );

-- name: DeleteTrickLinksOf :exec
DELETE FROM trick_links WHERE trick_id = $1;

-- name: MoveTrickReferences :exec
-- Points the source's live references (both ways) at the target, unless
-- that would make one refer to itself or repeat one the target has.
UPDATE trick_references r
SET from_trick_id = CASE WHEN r.from_trick_id = sqlc.arg(source)::uuid THEN sqlc.arg(target)::uuid ELSE r.from_trick_id END,
    to_trick_id = CASE WHEN r.to_trick_id = sqlc.arg(source)::uuid THEN sqlc.arg(target)::uuid ELSE r.to_trick_id END
WHERE r.deleted_at IS NULL
  AND (r.from_trick_id = sqlc.arg(source)::uuid OR r.to_trick_id = sqlc.arg(source)::uuid)
  AND r.from_trick_id <> sqlc.arg(target)::uuid
  AND r.to_trick_id <> sqlc.arg(target)::uuid
  AND NOT EXISTS (
      SELECT 1 FROM trick_references o
      WHERE o.deleted_at IS NULL AND o.kind = r.kind
        AND o.from_trick_id = CASE WHEN r.from_trick_id = sqlc.arg(source)::uuid THEN sqlc.arg(target)::uuid ELSE r.from_trick_id END
        AND o.to_trick_id = CASE WHEN r.to_trick_id = sqlc.arg(source)::uuid THEN sqlc.arg(target)::uuid ELSE r.to_trick_id END
  );

-- name: SoftDeleteTrickReferencesOf :exec
UPDATE trick_references SET deleted_at = $2, deleted_by = $3
WHERE deleted_at IS NULL AND (from_trick_id = $1 OR to_trick_id = $1);

-- name: ListTrickNotesOf :many
SELECT user_id, trick_id, note, difficulty, created_at, updated_at
FROM trick_notes
WHERE trick_id = ANY (sqlc.arg(trick_ids)::uuid[]);

-- name: DeleteTrickNotesOf :exec
DELETE FROM trick_notes WHERE trick_id = $1;

-- name: DropTrickListTombstones :exec
-- The target's deleted items in the lists the source is live in, which
-- would otherwise block moving the source's item there (the key is
-- (list, trick), tombstones included).
DELETE FROM trick_list_items t
WHERE t.trick_id = sqlc.arg(target)::uuid AND t.deleted_at IS NOT NULL
  AND EXISTS (
      SELECT 1 FROM trick_list_items s
      WHERE s.trick_list_id = t.trick_list_id AND s.trick_id = sqlc.arg(source)::uuid AND s.deleted_at IS NULL
  );

-- name: MoveTrickListItems :exec
-- The source's place in each list the target isn't on yet.
UPDATE trick_list_items s
SET trick_id = sqlc.arg(target)::uuid, updated_at = sqlc.arg(now), updated_by = sqlc.arg(user_id)
WHERE s.trick_id = sqlc.arg(source)::uuid AND s.deleted_at IS NULL
  AND NOT EXISTS (
      SELECT 1 FROM trick_list_items t
      WHERE t.trick_list_id = s.trick_list_id AND t.trick_id = sqlc.arg(target)::uuid
  );

-- name: SoftDeleteTrickListItemsOf :exec
UPDATE trick_list_items SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3
WHERE trick_id = $1 AND deleted_at IS NULL;

-- name: CopyTrickSnoozesTo :exec
-- A snooze on either trick carries over; the later one wins.
INSERT INTO trick_snoozes (user_id, trick_id, until, created_at)
SELECT user_id, sqlc.arg(target)::uuid, until, created_at
FROM trick_snoozes
WHERE trick_id = sqlc.arg(source)::uuid
ON CONFLICT (user_id, trick_id) DO UPDATE
    SET until = GREATEST(trick_snoozes.until, excluded.until);

-- name: DeleteTrickSnoozesOf :exec
DELETE FROM trick_snoozes WHERE trick_id = $1;

-- name: MoveTrickGoals :exec
UPDATE goal SET trick_id = sqlc.arg(target)::uuid, updated_at = sqlc.arg(now), updated_by = sqlc.arg(user_id)
WHERE trick_id = sqlc.arg(source)::uuid AND deleted_at IS NULL;

-- name: ListLiveGoalsOfTrick :many
-- Every user's live goals on a trick, achieved ones first, so merging
-- keeps an achieved goal over an equal open one.
SELECT * FROM goal
WHERE trick_id = $1 AND deleted_at IS NULL
ORDER BY achieved_at NULLS LAST, created_at;

-- name: CopyProjectGoalMemberships :exec
-- Puts goal_id into every project from_goal_id is in.
INSERT INTO project_goal (project_id, goal_id, created_at)
SELECT project_id, sqlc.arg(goal_id)::uuid, created_at
FROM project_goal
WHERE goal_id = sqlc.arg(from_goal_id)::uuid
ON CONFLICT (project_id, goal_id) DO NOTHING;

-- name: ListLiveLogsOfTricks :many
SELECT * FROM practice_log
WHERE trick_id = ANY (sqlc.arg(trick_ids)::uuid[]) AND deleted_at IS NULL
ORDER BY performed_at, id;

-- name: SetMergedLog :exec
-- Turns a log into the summary of a merged (session, metric).
UPDATE practice_log
SET trick_id = $2, grain = 'summary', attempts = $3, sum_value = $4, max_value = $5, min_value = $6,
    performed_at = $7, updated_at = $8, updated_by = $9
WHERE id = $1 AND deleted_at IS NULL;

-- name: MoveTrickLogs :exec
UPDATE practice_log SET trick_id = sqlc.arg(target)::uuid, updated_at = sqlc.arg(now), updated_by = sqlc.arg(user_id)
WHERE trick_id = sqlc.arg(source)::uuid AND deleted_at IS NULL;
