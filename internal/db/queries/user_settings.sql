-- name: GetUserSettings :one
SELECT * FROM user_settings WHERE user_id = $1;

-- name: UpsertUserSettings :one
INSERT INTO user_settings (user_id, practice_reminders, updated_at)
VALUES ($1, $2, $3)
ON CONFLICT (user_id) DO UPDATE
    SET practice_reminders = excluded.practice_reminders, updated_at = excluded.updated_at
RETURNING *;
