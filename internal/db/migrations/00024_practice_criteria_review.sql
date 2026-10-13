-- +goose Up
-- What counts as a successful practice of a trick ("50 catches"), and the
-- spaced-repetition schedule that follows from it (#84; docs/adr/0002).

-- One live criterion per (user, trick): the baseline bar. Same shape as
-- goal, deliberately a separate entity -- a goal is an ambition reached
-- once (achieved_at), a criterion is a recurring bar that gets tuned.
CREATE TABLE practice_criterion (
    id         uuid PRIMARY KEY,
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    trick_id   uuid NOT NULL REFERENCES tricks (id) ON DELETE CASCADE,
    metric     metric NOT NULL,
    -- Evaluated over a single session; see criterion_stat in 00023 for
    -- what each value reads. A volume bar (total, count) is a legitimate
    -- baseline for a trick you cannot hold yet: "10 attempts at 5 ball"
    -- is what counts as having practiced it.
    stat       criterion_stat NOT NULL DEFAULT 'best',
    comparator comparator NOT NULL DEFAULT 'gte',
    target     numeric NOT NULL,
    -- Set only for a one-sided pattern graded per hand, like goal.side.
    side       hand_side,
    created_at timestamptz NOT NULL,
    created_by uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    updated_at timestamptz NOT NULL,
    updated_by uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    deleted_at timestamptz,
    deleted_by uuid REFERENCES users (id) ON DELETE CASCADE,
    CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

CREATE UNIQUE INDEX practice_criterion_user_trick_idx ON practice_criterion (user_id, trick_id) WHERE deleted_at IS NULL;
CREATE INDEX practice_criterion_trick_id_idx ON practice_criterion (trick_id);

-- When a trick comes back around. Personal state, one row per (user,
-- trick), hard-deleted like trick_snoozes was -- it carries no history
-- worth tombstoning, since trick_review_event is the history.
CREATE TABLE trick_review (
    user_id          uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    trick_id         uuid NOT NULL REFERENCES tricks (id) ON DELETE CASCADE,
    due_at           timestamptz NOT NULL,
    -- NULL until the first grade: a row can exist from a snooze alone,
    -- which sets a due date without claiming to know an interval.
    interval_days    integer,
    ease             numeric,
    lapses           integer NOT NULL DEFAULT 0,
    -- Opting a trick out of review lives here, not in a tag: a tag is a
    -- property of the trick in the library, review state is per user.
    opted_out        boolean NOT NULL DEFAULT false,
    last_reviewed_at timestamptz,
    created_at       timestamptz NOT NULL,
    updated_at       timestamptz NOT NULL,
    PRIMARY KEY (user_id, trick_id),
    CONSTRAINT trick_review_graded_together CHECK ((interval_days IS NULL) = (ease IS NULL)),
    CONSTRAINT trick_review_interval_positive CHECK (interval_days IS NULL OR interval_days >= 1),
    CONSTRAINT trick_review_ease_floor CHECK (ease IS NULL OR ease >= 1.3)
);

CREATE INDEX trick_review_due_idx ON trick_review (user_id, due_at) WHERE NOT opted_out;
CREATE INDEX trick_review_trick_id_idx ON trick_review (trick_id);

-- A snooze is now a due-date push, so trick_snoozes becomes trick_review
-- rows with no interval yet. user_settings.snooze_days keeps its meaning:
-- how far the push goes.
INSERT INTO trick_review (user_id, trick_id, due_at, created_at, updated_at)
SELECT user_id, trick_id, until, created_at, created_at FROM trick_snoozes
ON CONFLICT DO NOTHING;

DROP TABLE trick_snoozes;

-- Every grading, so the schedule can be explained and replayed. A column
-- on practice_log was rejected: a grade is not a property of a
-- measurement, grading without a log has to be possible, and deleting a
-- log would silently rewrite the schedule's past.
CREATE TYPE review_grade AS ENUM ('fail', 'hard', 'good', 'easy');
CREATE TYPE review_source AS ENUM ('derived', 'manual');

CREATE TABLE trick_review_event (
    id                  uuid PRIMARY KEY,
    user_id             uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    trick_id            uuid NOT NULL REFERENCES tricks (id) ON DELETE CASCADE,
    graded_at           timestamptz NOT NULL,
    grade               review_grade NOT NULL,
    source              review_source NOT NULL,
    -- What the grade was read from, kept loosely: deleting a log or a
    -- session must not erase the grade it produced.
    log_id              uuid REFERENCES practice_log (id) ON DELETE SET NULL,
    session_id          uuid REFERENCES practice_session (id) ON DELETE SET NULL,
    -- What was achieved against which bar, for a readable history
    -- ("52 >= 50 -> good"). NULL for a manual grade.
    achieved            numeric,
    target              numeric,
    -- The schedule this grade produced. Denormalized -- the interval
    -- function could recompute it -- but a snapshot is what keeps old
    -- history readable after the algorithm is tuned.
    interval_days_after integer NOT NULL,
    ease_after          numeric NOT NULL,
    due_at_after        timestamptz NOT NULL,
    created_at          timestamptz NOT NULL
);

CREATE INDEX trick_review_event_user_trick_idx ON trick_review_event (user_id, trick_id, graded_at DESC);
CREATE INDEX trick_review_event_log_id_idx ON trick_review_event (log_id);

-- +goose Down
DROP TABLE trick_review_event;
DROP TYPE review_source;
DROP TYPE review_grade;

CREATE TABLE trick_snoozes (
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    trick_id   uuid NOT NULL REFERENCES tricks (id) ON DELETE CASCADE,
    until      timestamptz NOT NULL,
    created_at timestamptz NOT NULL,
    PRIMARY KEY (user_id, trick_id)
);
CREATE INDEX trick_snoozes_trick_id_idx ON trick_snoozes (trick_id);
-- Only ungraded rows were ever snoozes; graded schedules have no home here.
INSERT INTO trick_snoozes (user_id, trick_id, until, created_at)
SELECT user_id, trick_id, due_at, created_at FROM trick_review WHERE interval_days IS NULL;

DROP TABLE trick_review;
DROP TABLE practice_criterion;
