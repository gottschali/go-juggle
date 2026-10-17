-- name: GetUserSettings :one
SELECT * FROM user_settings WHERE user_id = $1;

-- name: UpsertUserSettings :one
INSERT INTO user_settings (user_id, practice_reminders, color_scheme, snooze_days, news_emails, tour_completed, updated_at)
VALUES ($1, $2, $3, $4, $5, $6, $7)
ON CONFLICT (user_id) DO UPDATE
    SET practice_reminders = excluded.practice_reminders,
        color_scheme = excluded.color_scheme,
        snooze_days = excluded.snooze_days,
        news_emails = excluded.news_emails,
        tour_completed = excluded.tour_completed,
        updated_at = excluded.updated_at
RETURNING *;
