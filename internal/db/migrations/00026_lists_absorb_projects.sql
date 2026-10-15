-- +goose Up
-- Projects and lists were two shapes of the same thing: a named, possibly
-- shared collection a user works through. A list held tricks, a project
-- held goals, and every goal is on a trick -- so a project was a list
-- whose items carry goals. Keeping both meant two pages, two visibility
-- enums and two icons for one idea, and no way to ask "what am I aiming
-- for on this list?".
--
-- Lists absorb projects: a goal now points at the list it belongs to
-- (NULL for a goal that stands on its trick alone), and each project
-- becomes a trick list with the same id, so its links keep working.

-- list_visibility gains the link-only tier project_visibility had.
-- Recreated rather than ALTER TYPE ... ADD VALUE, which no Down migration
-- can undo.
-- The partial index's predicate compares visibility to a literal of the
-- old type, which blocks the column's type change: it is rebuilt after.
-- practice_template shares the enum, so it is converted along with it;
-- only lists offer the new tier in the API.
DROP INDEX trick_lists_public_name_idx;
ALTER TABLE trick_lists ALTER COLUMN visibility DROP DEFAULT;
ALTER TABLE practice_template ALTER COLUMN visibility DROP DEFAULT;
ALTER TYPE list_visibility RENAME TO list_visibility_old;
CREATE TYPE list_visibility AS ENUM ('private', 'shared', 'public');
ALTER TABLE trick_lists
    ALTER COLUMN visibility TYPE list_visibility USING visibility::text::list_visibility,
    ALTER COLUMN visibility SET DEFAULT 'private';
ALTER TABLE practice_template
    ALTER COLUMN visibility TYPE list_visibility USING visibility::text::list_visibility,
    ALTER COLUMN visibility SET DEFAULT 'private';
DROP TYPE list_visibility_old;
CREATE INDEX trick_lists_public_name_idx ON trick_lists (name) WHERE visibility = 'public' AND deleted_at IS NULL;

-- A goal belongs to at most one list: the list whose item for its trick
-- it is a goal on. project_goal was many-to-many, which showed the same
-- goal's progress in several places and made "the goals of this list
-- item" ambiguous; one list per goal is what the UI ever displayed.
ALTER TABLE goal ADD COLUMN trick_list_id uuid REFERENCES trick_lists (id) ON DELETE SET NULL;
CREATE INDEX goal_trick_list_id_idx ON goal (trick_list_id) WHERE trick_list_id IS NOT NULL;

-- Every project, tombstones included, becomes a list with the same id.
-- trick_lists has no unique (user_id, name) index, so a project sharing
-- its name with a list is no problem. DO NOTHING on the id: the Down
-- migration leaves the converted lists in place, so a down-then-up cycle
-- meets them again.
INSERT INTO trick_lists (
    id, user_id, name, description, icon, visibility,
    created_at, created_by, updated_at, updated_by, deleted_at, deleted_by
)
SELECT
    p.id, p.user_id, p.name, p.description, p.icon,
    CASE p.visibility WHEN 'shared' THEN 'shared'::list_visibility ELSE 'private'::list_visibility END,
    p.created_at, p.created_by, p.updated_at, p.updated_by, p.deleted_at, p.deleted_by
FROM project p
ON CONFLICT (id) DO NOTHING;

-- A goal in several projects lands in the one it joined first; the other
-- memberships are dropped, since a goal now has one list.
UPDATE goal g
SET trick_list_id = m.project_id
FROM (
    SELECT pg.goal_id, pg.project_id,
           row_number() OVER (PARTITION BY pg.goal_id ORDER BY pg.created_at, pg.project_id) AS rank
    FROM project_goal pg
) m
WHERE m.goal_id = g.id AND m.rank = 1;

-- Those goals' tricks become their list's items, in the order the goals
-- were created. position is a base62 key ordered by plain byte
-- comparison, like internal/fracindex's: three digits from the middle of
-- the key space, 62 apart, so there is room before, between and after
-- them. A trick with several goals on one list is one item.
INSERT INTO trick_list_items (
    trick_list_id, trick_id, position, created_at, created_by, updated_at, updated_by
)
SELECT
    n.trick_list_id, n.trick_id,
    substr(d.digits, (n.slot / 3844) % 62 + 1, 1)
        || substr(d.digits, (n.slot / 62) % 62 + 1, 1)
        || substr(d.digits, n.slot % 62 + 1, 1),
    n.created_at, l.user_id, n.created_at, l.user_id
FROM (
    SELECT
        f.trick_list_id, f.trick_id, f.created_at,
        119164 + 62 * (row_number() OVER (
            PARTITION BY f.trick_list_id ORDER BY f.created_at, f.trick_id
        ) - 1)::int AS slot
    FROM (
        SELECT DISTINCT ON (g.trick_list_id, g.trick_id)
               g.trick_list_id, g.trick_id, g.created_at
        FROM goal g
        WHERE g.trick_list_id IS NOT NULL AND g.deleted_at IS NULL
        ORDER BY g.trick_list_id, g.trick_id, g.created_at
    ) f
) n
JOIN trick_lists l ON l.id = n.trick_list_id
CROSS JOIN (SELECT '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'::text AS digits) d
ON CONFLICT (trick_list_id, trick_id) DO NOTHING;

DROP TABLE project_goal;
DROP TABLE project;
DROP TYPE project_visibility;

-- +goose Down
CREATE TYPE project_visibility AS ENUM ('private', 'shared');

CREATE TABLE project (
    id          uuid PRIMARY KEY,
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name        text NOT NULL,
    description text,
    visibility  project_visibility NOT NULL DEFAULT 'private',
    icon        text CHECK (char_length(icon) BETWEEN 1 AND 16),
    created_at  timestamptz NOT NULL,
    created_by  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    updated_at  timestamptz NOT NULL,
    updated_by  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    deleted_at  timestamptz,
    deleted_by  uuid REFERENCES users (id) ON DELETE CASCADE,
    CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

CREATE INDEX project_user_id_idx ON project (user_id);

CREATE TABLE project_goal (
    project_id uuid NOT NULL REFERENCES project (id) ON DELETE CASCADE,
    goal_id    uuid NOT NULL REFERENCES goal (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL,
    PRIMARY KEY (project_id, goal_id)
);

CREATE INDEX project_goal_goal_id_idx ON project_goal (goal_id);

-- Every list that goals point at becomes a project again. A list that
-- only ever held tricks has no goals, so it stays a list alone, and the
-- tricks of the ones that come back stay on the list too. The round trip
-- is lossy either way: a project whose every goal belonged to another
-- project first does not come back, and nothing restores the second
-- membership of a goal that was in two.
INSERT INTO project (
    id, user_id, name, description, visibility, icon,
    created_at, created_by, updated_at, updated_by, deleted_at, deleted_by
)
SELECT DISTINCT
    l.id, l.user_id, l.name, l.description,
    CASE l.visibility WHEN 'private' THEN 'private'::project_visibility ELSE 'shared'::project_visibility END,
    CASE WHEN char_length(l.icon) BETWEEN 1 AND 16 THEN l.icon END,
    l.created_at, l.created_by, l.updated_at, l.updated_by, l.deleted_at, l.deleted_by
FROM trick_lists l
JOIN goal g ON g.trick_list_id = l.id;

INSERT INTO project_goal (project_id, goal_id, created_at)
SELECT g.trick_list_id, g.id, g.created_at
FROM goal g
WHERE g.trick_list_id IS NOT NULL;

DROP INDEX goal_trick_list_id_idx;
ALTER TABLE goal DROP COLUMN trick_list_id;

-- 'shared' lists become private again: there is no link-only tier left.
UPDATE trick_lists SET visibility = 'private' WHERE visibility = 'shared';
UPDATE practice_template SET visibility = 'private' WHERE visibility = 'shared';
DROP INDEX trick_lists_public_name_idx;
ALTER TABLE trick_lists ALTER COLUMN visibility DROP DEFAULT;
ALTER TABLE practice_template ALTER COLUMN visibility DROP DEFAULT;
ALTER TYPE list_visibility RENAME TO list_visibility_old;
CREATE TYPE list_visibility AS ENUM ('private', 'public');
ALTER TABLE trick_lists
    ALTER COLUMN visibility TYPE list_visibility USING visibility::text::list_visibility,
    ALTER COLUMN visibility SET DEFAULT 'private';
ALTER TABLE practice_template
    ALTER COLUMN visibility TYPE list_visibility USING visibility::text::list_visibility,
    ALTER COLUMN visibility SET DEFAULT 'private';
DROP TYPE list_visibility_old;
CREATE INDEX trick_lists_public_name_idx ON trick_lists (name) WHERE visibility = 'public' AND deleted_at IS NULL;
