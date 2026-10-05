-- +goose Up
-- A project groups goals (at least one, kept by the service rather than a
-- constraint) under a name, and is complete once all of them are. Its
-- progress is derived from its goals, never stored.
CREATE TABLE project (
    id          uuid PRIMARY KEY,
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name        text NOT NULL,
    description text,
    created_at  timestamptz NOT NULL,
    created_by  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    updated_at  timestamptz NOT NULL,
    updated_by  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    deleted_at  timestamptz,
    deleted_by  uuid REFERENCES users (id) ON DELETE CASCADE,
    CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

CREATE INDEX project_user_id_idx ON project (user_id);

-- Membership only, like trick_tags: a goal is in a project or it isn't,
-- so removal is a hard delete. A goal may be in several projects.
CREATE TABLE project_goal (
    project_id uuid NOT NULL REFERENCES project (id) ON DELETE CASCADE,
    goal_id    uuid NOT NULL REFERENCES goal (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL,
    PRIMARY KEY (project_id, goal_id)
);

CREATE INDEX project_goal_goal_id_idx ON project_goal (goal_id);

-- +goose Down
DROP TABLE project_goal;
DROP TABLE project;
