-- +goose Up
-- Serialize usage changes on one small row per account. The service checks
-- the resulting counts inside the writing transaction, including batch writes.
CREATE TABLE account_usage (
    user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
    tricks bigint NOT NULL DEFAULT 0,
    logs bigint NOT NULL DEFAULT 0
);
-- Hold off writes between the backfill and trigger installation.
LOCK TABLE tricks, practice_log IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO account_usage (user_id, tricks, logs)
SELECT id,
    (SELECT count(*) FROM tricks WHERE owner_id = users.id AND deleted_at IS NULL),
    (SELECT count(*) FROM practice_log WHERE user_id = users.id AND deleted_at IS NULL)
FROM users;

-- +goose StatementBegin
CREATE FUNCTION adjust_account_usage() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    previous_owner uuid;
    next_owner uuid;
    is_trick boolean := TG_TABLE_NAME = 'tricks';
BEGIN
    IF TG_OP <> 'INSERT' AND OLD.deleted_at IS NULL THEN
        IF is_trick THEN previous_owner := OLD.owner_id;
        ELSE previous_owner := OLD.user_id; END IF;
    END IF;
    IF TG_OP <> 'DELETE' AND NEW.deleted_at IS NULL THEN
        IF is_trick THEN next_owner := NEW.owner_id;
        ELSE next_owner := NEW.user_id; END IF;
    END IF;
    IF previous_owner IS NOT DISTINCT FROM next_owner THEN RETURN NULL; END IF;
    IF previous_owner IS NOT NULL THEN
        UPDATE account_usage SET tricks = tricks - is_trick::int, logs = logs - (NOT is_trick)::int
        WHERE user_id = previous_owner;
    END IF;
    IF next_owner IS NOT NULL THEN
        INSERT INTO account_usage (user_id, tricks, logs)
        VALUES (next_owner, is_trick::int, (NOT is_trick)::int)
        ON CONFLICT (user_id) DO UPDATE SET tricks = account_usage.tricks + EXCLUDED.tricks,
                                            logs = account_usage.logs + EXCLUDED.logs;
    END IF;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd
CREATE TRIGGER tricks_account_usage AFTER INSERT OR DELETE OR UPDATE OF owner_id, deleted_at
    ON tricks FOR EACH ROW EXECUTE FUNCTION adjust_account_usage();
CREATE TRIGGER logs_account_usage AFTER INSERT OR DELETE OR UPDATE OF user_id, deleted_at
    ON practice_log FOR EACH ROW EXECUTE FUNCTION adjust_account_usage();
CREATE INDEX feedback_sender_time_idx ON feedback (user_id, created_at DESC) WHERE user_id IS NOT NULL;

-- +goose Down
DROP INDEX feedback_sender_time_idx;
DROP TRIGGER logs_account_usage ON practice_log;
DROP TRIGGER tricks_account_usage ON tricks;
DROP FUNCTION adjust_account_usage();
DROP TABLE account_usage;
