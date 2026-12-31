-- name: GetRecordedSession :one
-- The session a recorder's id stands for, deleted or not: a repeat of a
-- deleted one is recognised and skipped.
SELECT * FROM practice_session WHERE user_id = $1 AND recorder_session_id = $2;

-- name: CreateRecordedSession :one
INSERT INTO practice_session (
    id, user_id, status, started_at, ended_at, recorder_session_id, recorder_device, recorder_wrist, recorder_ended_at,
    created_at, created_by, updated_at, updated_by
)
VALUES (
    sqlc.arg(id), sqlc.arg(user_id), 'done', sqlc.arg(started_at), sqlc.arg(ended_at),
    sqlc.arg(recorder_session_id), sqlc.narg(recorder_device), sqlc.narg(recorder_wrist), sqlc.narg(recorder_ended_at),
    sqlc.arg(now), sqlc.arg(user_id), sqlc.arg(now), sqlc.arg(user_id)
)
RETURNING *;

-- name: PractisePlanOnRecorder :one
-- Turns a plan into the finished session a recorder made of it. No row for
-- one that is not a plan any more.
UPDATE practice_session
SET status = 'done', started_at = sqlc.arg(started_at), ended_at = sqlc.arg(ended_at),
    recorder_session_id = sqlc.arg(recorder_session_id), recorder_device = sqlc.narg(recorder_device),
    recorder_wrist = sqlc.narg(recorder_wrist), recorder_ended_at = sqlc.narg(recorder_ended_at),
    updated_at = sqlc.arg(now), updated_by = sqlc.arg(user_id)
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id) AND status = 'planned' AND deleted_at IS NULL
RETURNING *;

-- name: SetRecordedSessionEnd :one
UPDATE practice_session
SET ended_at = sqlc.arg(ended_at), recorder_ended_at = sqlc.narg(recorder_ended_at),
    updated_at = sqlc.arg(now), updated_by = user_id
WHERE id = sqlc.arg(id)
RETURNING *;

-- name: ListRecordedRunNumbers :many
SELECT n FROM recorded_run WHERE session_id = sqlc.arg(session_id) AND n = ANY(sqlc.arg(numbers)::bigint[]);

-- name: CreateRecordedRun :exec
INSERT INTO recorded_run (
    session_id, n, performed_at, seconds, catches, hand_catches,
    trick_ref, name, siteswap, props, prop_type, log_id, settled_at
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13);

-- name: ListUnsortedRuns :many
-- A user's runs that wait for a trick, newest session first.
SELECT r.* FROM recorded_run r
JOIN practice_session s ON s.id = r.session_id
WHERE s.user_id = $1 AND s.deleted_at IS NULL AND r.settled_at IS NULL
ORDER BY s.started_at DESC, s.id, r.n;

-- name: CountUnsortedRuns :one
SELECT count(*) FROM recorded_run r
JOIN practice_session s ON s.id = r.session_id
WHERE s.user_id = $1 AND s.deleted_at IS NULL AND r.settled_at IS NULL;

-- name: LockUnsortedRuns :many
SELECT * FROM recorded_run
WHERE session_id = sqlc.arg(session_id) AND n = ANY(sqlc.arg(numbers)::bigint[]) AND settled_at IS NULL
ORDER BY n
FOR UPDATE;

-- name: SettleRecordedRun :exec
-- The run became a log, or with none was thrown away.
UPDATE recorded_run SET settled_at = sqlc.arg(now), log_id = sqlc.narg(log_id)
WHERE session_id = sqlc.arg(session_id) AND n = sqlc.arg(n);

-- name: ListSessionSummaryKeys :many
-- What a session holds a summary of, next to which practice_log_guard
-- refuses single runs.
SELECT trick_id, metric, prop FROM practice_log
WHERE session_id = $1 AND grain = 'summary' AND deleted_at IS NULL;

-- name: ListTrickBests :many
-- The user's best of each trick, per metric and the prop the logs count as.
SELECT trick_id, metric, prop, MAX(max_value)::numeric AS best
FROM practice_reading
WHERE user_id = sqlc.arg(user_id) AND trick_id = ANY(sqlc.arg(trick_ids)::uuid[])
  AND deleted_at IS NULL AND max_value IS NOT NULL
GROUP BY trick_id, metric, prop;

-- name: ListTricksAwaitingBest :many
-- The tricks of a session with a run that may be a new best and was not
-- confirmed yet.
SELECT DISTINCT trick_id FROM practice_log
WHERE session_id = $1 AND best_unconfirmed AND deleted_at IS NULL;

-- name: ConfirmBest :many
-- Lets a run count as a best, and with it every other unconfirmed run of the
-- trick that it beats, so that nobody is asked about those.
UPDATE practice_log l
SET best_unconfirmed = false, updated_at = sqlc.arg(now), updated_by = sqlc.arg(user_id)
FROM practice_log top
WHERE top.id = sqlc.arg(id) AND top.user_id = sqlc.arg(user_id) AND top.deleted_at IS NULL
  AND l.user_id = top.user_id AND l.trick_id = top.trick_id AND l.metric = top.metric
  AND l.prop IS NOT DISTINCT FROM top.prop
  AND l.best_unconfirmed AND l.deleted_at IS NULL
  AND (l.id = top.id OR (
    l.max_value <= top.max_value
    AND COALESCE(l.duration_seconds, 0) <= COALESCE(top.duration_seconds, 0)
  ))
RETURNING l.*;

-- name: SendPlanToWatch :one
-- Marks a plan for the watch, or takes the mark back with a NULL time. What a
-- watch fetched before says nothing about a plan sent anew.
UPDATE practice_session
SET watch_sent_at = sqlc.narg(sent_at), watch_fetched_at = NULL
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id) AND status = 'planned' AND deleted_at IS NULL
RETURNING *;

-- name: ListPlansForWatch :many
-- The plans marked for the watch, in ListPlannedSessions's order.
SELECT * FROM practice_session
WHERE user_id = $1 AND status = 'planned' AND deleted_at IS NULL AND watch_sent_at IS NOT NULL
ORDER BY scheduled_for ASC NULLS LAST, created_at ASC;

-- name: MarkPlansFetched :exec
UPDATE practice_session SET watch_fetched_at = sqlc.arg(now)
WHERE id = ANY(sqlc.arg(ids)::uuid[]);

-- name: PlanChangedAt :one
-- When a plan or one of its entries last changed, a removed entry included.
SELECT GREATEST(s.updated_at, (SELECT MAX(i.updated_at) FROM plan_item i WHERE i.session_id = s.id))::timestamptz AS changed_at
FROM practice_session s WHERE s.id = $1;

-- name: ListRecentTricks :many
-- The tricks a user practised last, latest first.
SELECT trick_id, MAX(performed_at)::timestamptz AS last_performed_at
FROM practice_log
WHERE user_id = sqlc.arg(user_id) AND deleted_at IS NULL
GROUP BY trick_id
ORDER BY last_performed_at DESC
LIMIT sqlc.arg(row_limit);
