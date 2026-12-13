-- +goose Up
-- A write that waited on a merge must not add data to its retired source.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION remember_trick_in_library() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    member_id uuid;
    item_trick_id uuid;
    trick_owner uuid;
    trick_visibility_value trick_visibility;
    last_publication timestamptz;
    retired_at timestamptz;
    redirect_id uuid;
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

    SELECT owner_id, visibility, published_at, deleted_at, merged_into_id
    INTO trick_owner, trick_visibility_value, last_publication, retired_at, redirect_id
    FROM tricks WHERE id = item_trick_id
    FOR SHARE;

    IF retired_at IS NOT NULL THEN
        IF redirect_id IS NOT NULL THEN
            RAISE EXCEPTION 'trick % was merged', item_trick_id
                USING ERRCODE = 'check_violation', CONSTRAINT = 'trick_was_merged';
        END IF;
        RETURN NULL;
    END IF;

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

-- +goose Down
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
