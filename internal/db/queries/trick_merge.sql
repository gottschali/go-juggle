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

-- name: MoveTrickReviews :exec
-- The source's review schedule for each user who has none on the target.
-- The target's own schedule wins: it is the trick that survives, so its
-- interval, ease and lapse count are the ones with history behind them.
-- Moved rather than merged for the same reason -- there is no meaningful
-- average of two schedules.
UPDATE trick_review r
SET trick_id = sqlc.arg(target)::uuid, updated_at = sqlc.arg(now)
WHERE r.trick_id = sqlc.arg(source)::uuid
  AND NOT EXISTS (
      SELECT 1 FROM trick_review t
      WHERE t.user_id = r.user_id AND t.trick_id = sqlc.arg(target)::uuid
  );

-- name: DeleteTrickReviewsOf :exec
DELETE FROM trick_review WHERE trick_id = $1;

-- name: MoveTrickReviewEvents :exec
-- Append-only history with no unique key, so all of it moves: the
-- grades stay readable, and nothing recomputes the schedule from them.
UPDATE trick_review_event SET trick_id = sqlc.arg(target)::uuid
WHERE trick_id = sqlc.arg(source)::uuid;

-- name: MoveTrickCriteria :exec
-- Same rule as the schedule: at most one live criterion per (user,
-- trick), and the target's bar is the one the user has been practicing
-- against, so the source's only moves where there is no target bar.
UPDATE practice_criterion c
SET trick_id = sqlc.arg(target)::uuid, updated_at = sqlc.arg(now), updated_by = sqlc.arg(user_id)
WHERE c.trick_id = sqlc.arg(source)::uuid AND c.deleted_at IS NULL
  AND NOT EXISTS (
      SELECT 1 FROM practice_criterion t
      WHERE t.user_id = c.user_id AND t.trick_id = sqlc.arg(target)::uuid AND t.deleted_at IS NULL
  );

-- name: SoftDeleteTrickCriteriaOf :exec
UPDATE practice_criterion SET deleted_at = $2, deleted_by = $3, updated_at = $2, updated_by = $3
WHERE trick_id = $1 AND deleted_at IS NULL;

-- name: MoveTrickPlanItems :exec
-- Unlike a list place, a plan entry has no (plan, trick) uniqueness to
-- defend: the same trick may appear twice in one plan, as a warmup entry
-- and a focused one with different bars. So every entry just moves.
UPDATE plan_item
SET trick_id = sqlc.arg(target)::uuid, updated_at = sqlc.arg(now), updated_by = sqlc.arg(user_id)
WHERE trick_id = sqlc.arg(source)::uuid AND deleted_at IS NULL;

-- name: MoveTrickTemplateItems :exec
UPDATE practice_template_item
SET trick_id = sqlc.arg(target)::uuid, updated_at = sqlc.arg(now), updated_by = sqlc.arg(user_id)
WHERE trick_id = sqlc.arg(source)::uuid AND deleted_at IS NULL;

-- name: MoveTrickGoals :exec
UPDATE goal SET trick_id = sqlc.arg(target)::uuid, updated_at = sqlc.arg(now), updated_by = sqlc.arg(user_id)
WHERE trick_id = sqlc.arg(source)::uuid AND deleted_at IS NULL;

-- name: ListLiveGoalsOfTrick :many
-- Every user's live goals on a trick, achieved ones first, so merging
-- keeps an achieved goal over an equal open one.
SELECT * FROM goal
WHERE trick_id = $1 AND deleted_at IS NULL
ORDER BY achieved_at NULLS LAST, created_at;

-- name: AdoptGoalTrickList :exec
-- Gives the kept goal the list the equal goal being dropped was on, so
-- merging two tricks does not take a list's goal away. The kept goal's
-- own list wins when it has one. A milestone stays one, whichever of the
-- two it was.
UPDATE goal k
SET trick_list_id = COALESCE(k.trick_list_id, d.trick_list_id),
    milestone = k.milestone OR d.milestone
FROM goal d
WHERE k.id = sqlc.arg(goal_id)::uuid AND d.id = sqlc.arg(from_goal_id)::uuid;

-- name: ListLiveLogsOfTricks :many
SELECT * FROM practice_log
WHERE trick_id = ANY (sqlc.arg(trick_ids)::uuid[]) AND deleted_at IS NULL
ORDER BY performed_at, id;

-- name: SetMergedLog :exec
-- Turns a log into the summary of a merged (session, metric).
UPDATE practice_log
SET trick_id = $2, grain = 'summary', attempts = $3, sum_value = $4, max_value = $5, min_value = $6,
    performed_at = $7, updated_at = $8, updated_by = $9, duration_seconds = $10
WHERE id = $1 AND deleted_at IS NULL;

-- name: MoveTrickLogs :exec
UPDATE practice_log SET trick_id = sqlc.arg(target)::uuid, updated_at = sqlc.arg(now), updated_by = sqlc.arg(user_id)
WHERE trick_id = sqlc.arg(source)::uuid AND deleted_at IS NULL;
