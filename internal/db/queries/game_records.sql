-- name: GetGameRecords :one
SELECT * FROM game_records WHERE user_id = $1;

-- Records only go up: each is the larger of the stored and the given value.
-- name: RaiseGameRecords :one
INSERT INTO game_records (user_id, cleared_level, hardcore_best)
VALUES ($1, $2, $3)
ON CONFLICT (user_id) DO UPDATE
    SET cleared_level = GREATEST(game_records.cleared_level, excluded.cleared_level),
        hardcore_best = GREATEST(game_records.hardcore_best, excluded.hardcore_best),
        updated_at = now()
RETURNING *;
