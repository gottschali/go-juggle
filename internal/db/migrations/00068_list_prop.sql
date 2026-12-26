-- +goose Up
-- The prop a list is for (#515), or NULL for any. A trick on it that is done
-- with anything (doc/adr/0014) is shown with the list's: 441 on a list of
-- club tricks is juggled with clubs.
ALTER TABLE trick_lists ADD COLUMN prop prop_kind;

-- Juggling Records' list of ball patterns, now beside those of clubs and
-- rings. The seeder finds a built-in list by its name.
UPDATE trick_lists l SET name = 'Popular ball tricks'
FROM users u
WHERE u.id = l.user_id AND u.is_system AND l.name = 'Popular on Juggling Records';

-- +goose Down
UPDATE trick_lists l SET name = 'Popular on Juggling Records'
FROM users u
WHERE u.id = l.user_id AND u.is_system AND l.name = 'Popular ball tricks';

ALTER TABLE trick_lists DROP COLUMN prop;
