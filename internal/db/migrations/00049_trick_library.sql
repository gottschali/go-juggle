-- +goose Up
CREATE TYPE trick_visibility AS ENUM ('private', 'public');
ALTER TABLE tricks ADD COLUMN visibility trick_visibility NOT NULL DEFAULT 'private';
CREATE INDEX tricks_public_siteswap_idx ON tricks (siteswap_id) WHERE visibility = 'public' AND deleted_at IS NULL;

CREATE TABLE trick_library (
    user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    trick_id uuid NOT NULL REFERENCES tricks (id) ON DELETE CASCADE,
    added_at timestamptz NOT NULL,
    archived_at timestamptz,
    PRIMARY KEY (user_id, trick_id)
);
CREATE INDEX trick_library_trick_idx ON trick_library (trick_id, user_id);

-- Keep writes out until the backfill and its triggers are both in place.
LOCK TABLE practice_log, goal, trick_lists, trick_list_items, trick_notes IN SHARE ROW EXCLUSIVE MODE;

INSERT INTO trick_library (user_id, trick_id, added_at)
SELECT evidence.user_id, evidence.trick_id, min(evidence.created_at)
FROM (
    SELECT owner_id AS user_id, id AS trick_id, created_at FROM tricks
    UNION ALL
    SELECT user_id, trick_id, created_at FROM practice_log WHERE deleted_at IS NULL
    UNION ALL
    SELECT user_id, trick_id, created_at FROM goal WHERE deleted_at IS NULL
    UNION ALL
    SELECT l.user_id, i.trick_id, i.created_at
    FROM trick_list_items i
    JOIN trick_lists l ON l.id = i.trick_list_id
    WHERE i.kind = 'trick' AND i.deleted_at IS NULL AND l.deleted_at IS NULL
    UNION ALL
    SELECT user_id, trick_id, created_at FROM trick_notes
) AS evidence
JOIN tricks t ON t.id = evidence.trick_id
WHERE t.deleted_at IS NULL AND (t.owner_id = evidence.user_id OR t.visibility = 'public')
GROUP BY evidence.user_id, evidence.trick_id;

-- +goose StatementBegin
CREATE FUNCTION remember_trick_in_library() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    member_id uuid;
    item_trick_id uuid;
BEGIN
    IF TG_TABLE_NAME <> 'trick_notes' THEN
        IF NEW.deleted_at IS NOT NULL THEN RETURN NULL; END IF;
    END IF;

    CASE TG_TABLE_NAME
        WHEN 'tricks' THEN
            member_id := NEW.owner_id;
            item_trick_id := NEW.id;
        WHEN 'trick_list_items' THEN
            IF NEW.kind <> 'trick' THEN RETURN NULL; END IF;
            SELECT user_id INTO member_id FROM trick_lists
            WHERE id = NEW.trick_list_id AND deleted_at IS NULL;
            item_trick_id := NEW.trick_id;
        ELSE
            member_id := NEW.user_id;
            item_trick_id := NEW.trick_id;
    END CASE;

    INSERT INTO trick_library (user_id, trick_id, added_at)
    SELECT member_id, id, NEW.created_at
    FROM tricks
    WHERE id = item_trick_id AND deleted_at IS NULL AND member_id IS NOT NULL
      AND (owner_id = member_id OR visibility = 'public')
    ON CONFLICT (user_id, trick_id) DO NOTHING;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER tricks_remember_library
    AFTER INSERT OR UPDATE OF owner_id, deleted_at ON tricks
    FOR EACH ROW EXECUTE FUNCTION remember_trick_in_library();
CREATE TRIGGER logs_remember_library
    AFTER INSERT OR UPDATE OF user_id, trick_id, deleted_at ON practice_log
    FOR EACH ROW EXECUTE FUNCTION remember_trick_in_library();
CREATE TRIGGER goals_remember_library
    AFTER INSERT OR UPDATE OF user_id, trick_id, deleted_at ON goal
    FOR EACH ROW EXECUTE FUNCTION remember_trick_in_library();
CREATE TRIGGER list_items_remember_library
    AFTER INSERT OR UPDATE OF trick_list_id, trick_id, kind, deleted_at ON trick_list_items
    FOR EACH ROW EXECUTE FUNCTION remember_trick_in_library();
CREATE TRIGGER trick_notes_remember_library
    AFTER INSERT OR UPDATE OF user_id, trick_id, note, difficulty ON trick_notes
    FOR EACH ROW EXECUTE FUNCTION remember_trick_in_library();

-- +goose Down
DROP TRIGGER trick_notes_remember_library ON trick_notes;
DROP TRIGGER list_items_remember_library ON trick_list_items;
DROP TRIGGER goals_remember_library ON goal;
DROP TRIGGER logs_remember_library ON practice_log;
DROP TRIGGER tricks_remember_library ON tricks;
DROP FUNCTION remember_trick_in_library();
DROP TABLE trick_library;
DROP INDEX tricks_public_siteswap_idx;
ALTER TABLE tricks DROP COLUMN visibility;
DROP TYPE trick_visibility;
