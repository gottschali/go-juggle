-- +goose Up
ALTER TYPE media_purpose ADD VALUE IF NOT EXISTS 'list_header';
ALTER TABLE trick_lists ADD COLUMN header_media_id uuid UNIQUE REFERENCES media (id) ON DELETE SET NULL;

-- +goose StatementBegin
CREATE FUNCTION link_list_header_media() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP <> 'DELETE' AND NEW.header_media_id IS NOT NULL THEN
        IF NEW.visibility <> 'private' AND NOT EXISTS (
            SELECT 1 FROM users u WHERE u.id = NEW.user_id AND u.role = 'admin' AND u.banned_at IS NULL
        ) THEN
            RAISE check_violation USING CONSTRAINT = 'list_header_private',
                MESSAGE = 'remove the header image before sharing this list';
        END IF;
        IF TG_OP = 'UPDATE' AND NEW.header_media_id = OLD.header_media_id THEN
            RETURN NULL;
        END IF;
        UPDATE media SET attached_at = now()
        WHERE id = NEW.header_media_id AND owner_id = NEW.user_id
          AND purpose = 'list_header' AND attached_at IS NULL AND deleted_at IS NULL;
        IF NOT FOUND THEN
            RAISE foreign_key_violation USING CONSTRAINT = 'list_header_owned',
                MESSAGE = 'list header must be an unattached upload owned by the list owner';
        END IF;
    END IF;
    IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.header_media_id IS NOT NULL THEN
        UPDATE media SET deleted_at = clock_timestamp()
        WHERE id = OLD.header_media_id AND deleted_at IS NULL;
    END IF;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER list_header_media_link AFTER INSERT OR UPDATE OF header_media_id, visibility OR DELETE ON trick_lists
FOR EACH ROW EXECUTE FUNCTION link_list_header_media();

-- +goose Down
DROP TRIGGER list_header_media_link ON trick_lists;
DROP FUNCTION link_list_header_media();
ALTER TABLE trick_lists DROP COLUMN header_media_id;
-- The media deletion trigger keeps the object ledger for backup retention.
DELETE FROM media WHERE purpose = 'list_header';
ALTER TYPE media_purpose RENAME TO media_purpose_with_list_header;
CREATE TYPE media_purpose AS ENUM ('profile_picture');
ALTER TABLE media ALTER COLUMN purpose TYPE media_purpose USING purpose::text::media_purpose;
DROP TYPE media_purpose_with_list_header;
