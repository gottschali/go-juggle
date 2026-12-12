-- +goose Up
CREATE TYPE media_purpose AS ENUM ('profile_picture');

-- Keep a ledger even after an account's media rows have cascaded away.
CREATE TABLE media_object (
    object_key text PRIMARY KEY,
    unreferenced_since timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE media (
    id uuid PRIMARY KEY,
    owner_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    purpose media_purpose NOT NULL,
    object_key text NOT NULL,
    content_type text NOT NULL,
    width int NOT NULL CHECK (width > 0),
    height int NOT NULL CHECK (height > 0),
    bytes int NOT NULL CHECK (bytes > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    attached_at timestamptz,
    deleted_at timestamptz
);

CREATE INDEX media_live_owner ON media (owner_id) WHERE deleted_at IS NULL;
CREATE INDEX media_live_object ON media (object_key) WHERE deleted_at IS NULL;
CREATE INDEX media_pending_upload ON media (created_at) WHERE deleted_at IS NULL AND attached_at IS NULL;
CREATE INDEX media_object_retention ON media_object (unreferenced_since);

ALTER TABLE user_profile ADD COLUMN picture_media_id uuid REFERENCES media (id) ON DELETE SET NULL;

-- The latest retiring reference starts the backup retention period. Account
-- deletion can remove the last live reference as well as already retired rows.
-- +goose StatementBegin
CREATE FUNCTION retain_media_object() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.deleted_at IS NULL THEN
        UPDATE media_object SET unreferenced_since = clock_timestamp()
        WHERE object_key = OLD.object_key;
    END IF;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER media_retention AFTER UPDATE OF deleted_at OR DELETE ON media
FOR EACH ROW EXECUTE FUNCTION retain_media_object();

-- Validate and attach in the same transaction as the profile update. Updating
-- the media row also serializes this write with expiry of unattached uploads.
-- +goose StatementBegin
CREATE FUNCTION link_profile_media() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.picture_media_id IS NOT DISTINCT FROM OLD.picture_media_id THEN
        RETURN NULL;
    END IF;

    IF TG_OP <> 'DELETE' AND NEW.picture_media_id IS NOT NULL THEN
        UPDATE media SET attached_at = COALESCE(attached_at, now())
        WHERE id = NEW.picture_media_id AND owner_id = NEW.user_id
          AND purpose = 'profile_picture' AND deleted_at IS NULL;
        IF NOT FOUND THEN
            RAISE foreign_key_violation USING CONSTRAINT = 'profile_picture_owned',
                MESSAGE = 'profile picture must be live media owned by the profile owner';
        END IF;
    END IF;

    IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.picture_media_id IS NOT NULL THEN
        UPDATE media SET deleted_at = clock_timestamp()
        WHERE id = OLD.picture_media_id AND deleted_at IS NULL;
    END IF;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER profile_media_link AFTER INSERT OR UPDATE OF picture_media_id OR DELETE ON user_profile
FOR EACH ROW EXECUTE FUNCTION link_profile_media();

-- +goose Down
DROP TRIGGER profile_media_link ON user_profile;
DROP FUNCTION link_profile_media();
ALTER TABLE user_profile DROP COLUMN picture_media_id;
DROP TABLE media;
DROP FUNCTION retain_media_object();
DROP TABLE media_object;
DROP TYPE media_purpose;
