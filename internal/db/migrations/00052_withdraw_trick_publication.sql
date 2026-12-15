-- +goose Up
-- Treat saved practice settings and plans as library use too. Retain the
-- existing lock ordering: library writes can share the trick's row lock,
-- while withdrawing publication takes an exclusive write lock.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION remember_trick_in_library() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    member_id uuid;
    item_trick_id uuid;
    trick_owner uuid;
    trick_visibility_value trick_visibility;
    last_publication timestamptz;
BEGIN
    IF TG_TABLE_NAME IN ('tricks', 'practice_log', 'goal', 'trick_list_items',
                         'practice_criterion', 'plan_item', 'practice_template_item') THEN
        IF NEW.deleted_at IS NOT NULL THEN RETURN NULL; END IF;
    END IF;

    CASE TG_TABLE_NAME
        WHEN 'tricks' THEN
            member_id := NEW.owner_id;
            item_trick_id := NEW.id;
        WHEN 'trick_list_items' THEN
            SELECT user_id INTO member_id FROM trick_lists
            WHERE id = NEW.trick_list_id AND deleted_at IS NULL;
            item_trick_id := NEW.trick_id;
        WHEN 'trick_tags' THEN
            member_id := NEW.tagged_by;
            item_trick_id := NEW.trick_id;
        WHEN 'plan_item' THEN
            SELECT user_id INTO member_id FROM practice_session
            WHERE id = NEW.session_id AND deleted_at IS NULL;
            item_trick_id := NEW.trick_id;
        WHEN 'practice_template_item' THEN
            SELECT user_id INTO member_id FROM practice_template
            WHERE id = NEW.template_id AND deleted_at IS NULL;
            item_trick_id := NEW.trick_id;
        ELSE
            member_id := NEW.user_id;
            item_trick_id := NEW.trick_id;
    END CASE;

    IF member_id IS NULL OR item_trick_id IS NULL THEN RETURN NULL; END IF;

    SELECT owner_id, visibility, published_at
    INTO trick_owner, trick_visibility_value, last_publication
    FROM tricks WHERE id = item_trick_id AND deleted_at IS NULL
    FOR SHARE;

    IF trick_owner = member_id OR trick_visibility_value = 'public' THEN
        INSERT INTO trick_library (user_id, trick_id, added_at)
        VALUES (member_id, item_trick_id, NEW.created_at)
        ON CONFLICT (user_id, trick_id) DO NOTHING;
    ELSIF last_publication IS NOT NULL THEN
        RAISE EXCEPTION 'trick % was withdrawn from the community', item_trick_id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trick_withdrawn_from_community';
    END IF;

    RETURN NULL;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER trick_tags_remember_library AFTER INSERT OR UPDATE OF tagged_by, trick_id ON trick_tags
    FOR EACH ROW EXECUTE FUNCTION remember_trick_in_library();
CREATE TRIGGER trick_rate_remember_library AFTER INSERT OR UPDATE ON trick_rate
    FOR EACH ROW EXECUTE FUNCTION remember_trick_in_library();
CREATE TRIGGER trick_review_remember_library AFTER INSERT OR UPDATE ON trick_review
    FOR EACH ROW EXECUTE FUNCTION remember_trick_in_library();
CREATE TRIGGER trick_review_events_remember_library AFTER INSERT OR UPDATE OF user_id, trick_id ON trick_review_event
    FOR EACH ROW EXECUTE FUNCTION remember_trick_in_library();
CREATE TRIGGER criteria_remember_library AFTER INSERT OR UPDATE OF user_id, trick_id, deleted_at ON practice_criterion
    FOR EACH ROW EXECUTE FUNCTION remember_trick_in_library();
CREATE TRIGGER plan_items_remember_library AFTER INSERT OR UPDATE OF session_id, trick_id, deleted_at ON plan_item
    FOR EACH ROW EXECUTE FUNCTION remember_trick_in_library();
CREATE TRIGGER template_items_remember_library AFTER INSERT OR UPDATE OF template_id, trick_id, deleted_at ON practice_template_item
    FOR EACH ROW EXECUTE FUNCTION remember_trick_in_library();

-- Keep the same evidence for backfills and tricks published later.
CREATE VIEW trick_library_usage AS
SELECT user_id, trick_id, created_at FROM practice_log WHERE deleted_at IS NULL
UNION ALL
SELECT user_id, trick_id, created_at FROM goal WHERE deleted_at IS NULL
UNION ALL
SELECT user_id, trick_id, created_at FROM trick_notes
UNION ALL
SELECT l.user_id, i.trick_id, i.created_at
FROM trick_list_items i JOIN trick_lists l ON l.id = i.trick_list_id
WHERE i.trick_id IS NOT NULL AND i.deleted_at IS NULL AND l.deleted_at IS NULL
UNION ALL
SELECT tagged_by AS user_id, trick_id, created_at FROM trick_tags
UNION ALL
SELECT user_id, trick_id, created_at FROM trick_rate
UNION ALL
SELECT user_id, trick_id, created_at FROM trick_review
UNION ALL
SELECT user_id, trick_id, created_at FROM trick_review_event
UNION ALL
SELECT user_id, trick_id, created_at FROM practice_criterion WHERE deleted_at IS NULL
UNION ALL
SELECT s.user_id, p.trick_id, p.created_at FROM plan_item p JOIN practice_session s ON s.id = p.session_id
WHERE p.deleted_at IS NULL AND s.deleted_at IS NULL
UNION ALL
SELECT t.user_id, i.trick_id, i.created_at FROM practice_template_item i JOIN practice_template t ON t.id = i.template_id
WHERE i.deleted_at IS NULL AND t.deleted_at IS NULL;

INSERT INTO trick_library (user_id, trick_id, added_at)
SELECT u.user_id, u.trick_id, min(u.created_at)
FROM trick_library_usage u
JOIN tricks t ON t.id = u.trick_id
WHERE t.deleted_at IS NULL AND t.visibility = 'public'
GROUP BY u.user_id, u.trick_id
ON CONFLICT (user_id, trick_id) DO NOTHING;

-- +goose Down
DROP VIEW trick_library_usage;
DROP TRIGGER template_items_remember_library ON practice_template_item;
DROP TRIGGER plan_items_remember_library ON plan_item;
DROP TRIGGER criteria_remember_library ON practice_criterion;
DROP TRIGGER trick_review_events_remember_library ON trick_review_event;
DROP TRIGGER trick_review_remember_library ON trick_review;
DROP TRIGGER trick_rate_remember_library ON trick_rate;
DROP TRIGGER trick_tags_remember_library ON trick_tags;

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION remember_trick_in_library() RETURNS trigger LANGUAGE plpgsql AS $$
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
