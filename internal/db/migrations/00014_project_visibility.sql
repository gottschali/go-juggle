-- +goose Up
-- private: only the owner sees the project. shared: anyone with its link
-- can see it and how far along its goals are, read-only. Unlike a public
-- list, a shared project isn't listed anywhere: the link is the only way
-- in.
CREATE TYPE project_visibility AS ENUM ('private', 'shared');

ALTER TABLE project ADD COLUMN visibility project_visibility NOT NULL DEFAULT 'private';

-- +goose Down
ALTER TABLE project DROP COLUMN visibility;
DROP TYPE project_visibility;
