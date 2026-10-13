-- +goose Up
-- A reusable plan (#119): the shape a recurring session has, stamped out
-- into a practice_session's plan_items when you start one. Mirrors
-- practice_session + plan_item, without the run state.
CREATE TABLE practice_template (
    id          uuid PRIMARY KEY,
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name        text NOT NULL,
    description text,
    -- A Phosphor icon name, like trick_lists.icon.
    icon        text,
    -- Sharing templates is intended but not built yet; the column is here
    -- so it is a UI change rather than a migration.
    visibility  list_visibility NOT NULL DEFAULT 'private',
    created_at  timestamptz NOT NULL,
    created_by  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    updated_at  timestamptz NOT NULL,
    updated_by  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    deleted_at  timestamptz,
    deleted_by  uuid REFERENCES users (id) ON DELETE CASCADE,
    CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

CREATE INDEX practice_template_user_id_idx ON practice_template (user_id);
CREATE UNIQUE INDEX practice_template_user_name_idx ON practice_template (user_id, name) WHERE deleted_at IS NULL;

CREATE TABLE practice_template_item (
    id          uuid PRIMARY KEY,
    template_id uuid NOT NULL REFERENCES practice_template (id) ON DELETE CASCADE,
    position    text COLLATE "C" NOT NULL,
    kind        plan_item_kind NOT NULL,
    trick_id    uuid REFERENCES tricks (id) ON DELETE CASCADE,
    note        text,
    metric      metric,
    stat        criterion_stat,
    comparator  comparator,
    target      numeric,
    side        hand_side,
    alarm       boolean NOT NULL DEFAULT false,
    created_at  timestamptz NOT NULL,
    created_by  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    updated_at  timestamptz NOT NULL,
    updated_by  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    deleted_at  timestamptz,
    deleted_by  uuid REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT practice_template_item_trick_kind CHECK ((kind = 'trick') = (trick_id IS NOT NULL)),
    CONSTRAINT practice_template_item_note_text CHECK ((kind = 'note') = (note IS NOT NULL)),
    CONSTRAINT practice_template_item_override_complete CHECK (
        num_nulls(metric, stat, comparator, target) IN (0, 4)
        AND (metric IS NULL OR trick_id IS NOT NULL)
    ),
    CONSTRAINT practice_template_item_alarm_duration CHECK (
        NOT alarm OR (metric = 'duration' AND stat = 'total') IS TRUE
    ),
    CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

CREATE UNIQUE INDEX practice_template_item_position_idx ON practice_template_item (template_id, position) WHERE deleted_at IS NULL;
CREATE INDEX practice_template_item_trick_id_idx ON practice_template_item (trick_id);

-- Which template a session was started from, so "run it again" and
-- per-template history are possible. Kept if the template is deleted.
ALTER TABLE practice_session
    ADD COLUMN template_id uuid REFERENCES practice_template (id) ON DELETE SET NULL;

CREATE INDEX practice_session_template_id_idx ON practice_session (template_id);

-- +goose Down
ALTER TABLE practice_session DROP COLUMN template_id;
DROP TABLE practice_template_item;
DROP TABLE practice_template;
