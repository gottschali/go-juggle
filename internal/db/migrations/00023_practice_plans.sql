-- +goose Up
-- A practice session gains a state, so a plan is just a session that
-- hasn't started yet (#119, #136; see docs/adr/0002). "Up next" is the
-- planned session without a date: adding a trick to it is how the queue
-- works, and starting practice turns it into the running session.
CREATE TYPE session_status AS ENUM ('planned', 'active', 'done');

ALTER TABLE practice_session
    ADD COLUMN status        session_status NOT NULL DEFAULT 'done',
    -- A date, not a timestamp: a plan is for a day, not for 14:30.
    ADD COLUMN scheduled_for date;

UPDATE practice_session SET status = (CASE WHEN ended_at IS NULL THEN 'active' ELSE 'done' END)::session_status;

-- started_at is NULL exactly while a session is only planned: it is set
-- when practice actually starts. The alternative -- keeping it NOT NULL
-- and filtering status in the stats queries -- was rejected because
-- DailyActivity and ActiveDays count sessions by started_at, so one
-- forgotten filter would let a plan made on Tuesday for Saturday light up
-- Tuesday on the heatmap and keep a streak alive with no catches.
ALTER TABLE practice_session
    ALTER COLUMN started_at DROP NOT NULL,
    ALTER COLUMN status DROP DEFAULT,
    ADD CONSTRAINT practice_session_planned_unstarted CHECK ((status = 'planned') = (started_at IS NULL)),
    ADD CONSTRAINT practice_session_done_ended CHECK ((status = 'done') = (ended_at IS NOT NULL));

-- A user has at most one undated plan -- the "Up next" queue -- so adding
-- a trick to it is an upsert. Dated plans are unrestricted.
CREATE UNIQUE INDEX practice_session_up_next_idx ON practice_session (user_id)
    WHERE status = 'planned' AND scheduled_for IS NULL AND deleted_at IS NULL;
CREATE INDEX practice_session_user_status_idx ON practice_session (user_id, status) WHERE deleted_at IS NULL;
CREATE INDEX practice_session_scheduled_for_idx ON practice_session (user_id, scheduled_for) WHERE status = 'planned' AND deleted_at IS NULL;

-- What a session plans to do, in order. A trick entry may carry its own
-- bar (an easy one for a warmup, a hard one for a focused session); NULL
-- means "use the trick's practice_criterion". That override decides
-- whether the entry is ticked off, never how spaced repetition grades the
-- trick -- see 00024.
CREATE TYPE plan_item_kind AS ENUM ('trick', 'note', 'review_slot');

-- Which number a bar reads off a session's logs for one trick. Deliberately
-- its own type rather than goal_stat, which it would otherwise mirror:
--   best  = MAX(max_value)                -- "50 catches in one run"
--   mean  = SUM(sum_value)/SUM(attempts)  -- "averaging 30 catches"
--   total = SUM(sum_value)                -- "10 minutes of 4 ball"
--   count = SUM(attempts)                 -- "10 attempts at 5 ball"
-- The last two are volume, which a goal has no use for (a goal is reached
-- once, and "practice it 10 times today" is not an ambition), while count
-- has no meaning at all outside a single session. Adding them to goal_stat
-- would mean an ALTER TYPE that no Down migration can undo, for the sake of
-- sharing a name with an enum whose values diverge anyway. All four fold out
-- of practice_log's stored columns at either grain; a median cannot, which
-- is why it is absent (a summary row keeps attempts/sum/max/min and no
-- distribution).
CREATE TYPE criterion_stat AS ENUM ('best', 'mean', 'total', 'count');

CREATE TABLE plan_item (
    -- No denormalized user_id: session_id is NOT NULL, so the owner is
    -- always one join away (unlike practice_log, which can stand alone).
    id           uuid PRIMARY KEY,
    session_id   uuid NOT NULL REFERENCES practice_session (id) ON DELETE CASCADE,
    -- COLLATE "C" for the same reason as trick_list_items.position: that
    -- is the ordering fracindex guarantees.
    position     text COLLATE "C" NOT NULL,
    kind         plan_item_kind NOT NULL,
    trick_id     uuid REFERENCES tricks (id) ON DELETE CASCADE,
    -- A free-text entry ("stretch 5 minutes"). Storing warmups as rows in
    -- tricks was rejected: they would take a name in the library and show
    -- up in search, the picker and the staleness suggestions forever.
    note         text,
    -- The override, same shape as goal (and practice_criterion).
    metric       metric,
    stat         criterion_stat,
    -- gte is a target the entry is open until it reaches; lte is a limit
    -- it is done respecting ("at most 15 minutes of 7 balls"). See the
    -- plan_item_alarm_duration comment and docs/adr/0002.
    comparator   comparator,
    target       numeric,
    side         hand_side,
    -- Ring when a duration gate's target is crossed: at 10 minutes of
    -- warmup so you know to move on, at 15 minutes of 7 balls so you know
    -- to stop. Only a total-duration bar can ring, because it is the only
    -- one whose crossing is a moment in time the client can predict from
    -- the clock. Timing a single run is a stopwatch (#130), not this.
    -- The check below ends in IS TRUE because an entry with no bar has a
    -- NULL metric, and NULL would let the check pass.
    alarm        boolean NOT NULL DEFAULT false,
    -- A trick entry's doneness is derived from the session's logs; these
    -- are for the cases that can't be: a note ticked off by hand, a trick
    -- the user marks done anyway, and "not today".
    completed_at timestamptz,
    skipped_at   timestamptz,
    created_at   timestamptz NOT NULL,
    created_by   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    updated_at   timestamptz NOT NULL,
    updated_by   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    deleted_at   timestamptz,
    deleted_by   uuid REFERENCES users (id) ON DELETE CASCADE,
    -- A trick entry names a trick; a note and an unresolved review slot
    -- don't. Filling a slot sets trick_id and flips kind to 'trick'.
    CONSTRAINT plan_item_trick_kind CHECK ((kind = 'trick') = (trick_id IS NOT NULL)),
    CONSTRAINT plan_item_note_text CHECK ((kind = 'note') = (note IS NOT NULL)),
    -- The override is all-or-nothing, and only a trick can have one.
    CONSTRAINT plan_item_override_complete CHECK (
        num_nulls(metric, stat, comparator, target) IN (0, 4)
        AND (metric IS NULL OR trick_id IS NOT NULL)
    ),
    CONSTRAINT plan_item_alarm_duration CHECK (
        NOT alarm OR (metric = 'duration' AND stat = 'total') IS TRUE
    ),
    CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

-- Partial, like trick_list_items: two live entries can't share a slot,
-- but a tombstoned one's position is free to reuse. Also serves the
-- ordered read of a session's plan.
CREATE UNIQUE INDEX plan_item_session_position_idx ON plan_item (session_id, position) WHERE deleted_at IS NULL;
CREATE INDEX plan_item_trick_id_idx ON plan_item (trick_id);

-- +goose Down
DROP TABLE plan_item;
DROP TYPE criterion_stat;
DROP TYPE plan_item_kind;
DROP INDEX practice_session_scheduled_for_idx;
DROP INDEX practice_session_user_status_idx;
DROP INDEX practice_session_up_next_idx;
DELETE FROM practice_session WHERE started_at IS NULL;
ALTER TABLE practice_session
    DROP CONSTRAINT practice_session_done_ended,
    DROP CONSTRAINT practice_session_planned_unstarted,
    ALTER COLUMN started_at SET NOT NULL,
    DROP COLUMN scheduled_for,
    DROP COLUMN status;
DROP TYPE session_status;
