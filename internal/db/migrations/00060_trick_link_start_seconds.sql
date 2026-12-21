-- +goose Up
ALTER TABLE trick_links ADD COLUMN start_seconds integer
    CHECK (start_seconds IS NULL OR (kind = 'media' AND start_seconds >= 0));

-- +goose Down
ALTER TABLE trick_links DROP COLUMN start_seconds;
