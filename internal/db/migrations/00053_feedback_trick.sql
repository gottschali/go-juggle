-- +goose Up
ALTER TABLE feedback ADD COLUMN trick_id uuid REFERENCES tricks (id) ON DELETE SET NULL;
CREATE INDEX feedback_trick_idx ON feedback (trick_id) WHERE trick_id IS NOT NULL;

-- +goose Down
ALTER TABLE feedback DROP COLUMN trick_id;
