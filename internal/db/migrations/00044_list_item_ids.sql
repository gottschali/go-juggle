-- List items get an identity of their own, a kind and a note (#407): a
-- list can hold notes between its tricks ("Before the shower, get the
-- 2-ball column steady"), and every trick on it can carry one ("keep the
-- throws at eye height"). As with practice plans (plan_item_kind), a note
-- is an item like any other, ordered by position; the endpoints address
-- items by id rather than by trick.

-- +goose Up
CREATE TYPE list_item_kind AS ENUM ('trick', 'note');

ALTER TABLE trick_list_items
    ADD COLUMN id uuid,
    ADD COLUMN kind list_item_kind NOT NULL DEFAULT 'trick',
    ADD COLUMN note text;

-- Items created from here on get client UUIDv7s; the existing ones only
-- need to be unique.
UPDATE trick_list_items SET id = gen_random_uuid();

ALTER TABLE trick_list_items DROP CONSTRAINT trick_list_items_pkey;
ALTER TABLE trick_list_items
    ALTER COLUMN id SET NOT NULL,
    ALTER COLUMN kind DROP DEFAULT,
    ALTER COLUMN trick_id DROP NOT NULL,
    ADD PRIMARY KEY (id),
    -- A trick item names its trick; a note item has none and says something.
    ADD CONSTRAINT trick_list_items_kind_check CHECK (
        CASE kind
            WHEN 'trick' THEN trick_id IS NOT NULL
            ELSE trick_id IS NULL AND note IS NOT NULL AND note <> ''
        END
    );

-- A trick is on a list once. Tombstones included, as the old primary key
-- was: putting a removed trick back revives its item (AddTrickListItem's
-- ON CONFLICT), keeping its id and creation time.
CREATE UNIQUE INDEX trick_list_items_list_trick_idx
    ON trick_list_items (trick_list_id, trick_id) WHERE trick_id IS NOT NULL;

-- +goose Down
DELETE FROM trick_list_items WHERE kind = 'note';
DROP INDEX trick_list_items_list_trick_idx;
ALTER TABLE trick_list_items
    DROP CONSTRAINT trick_list_items_kind_check,
    DROP CONSTRAINT trick_list_items_pkey;
ALTER TABLE trick_list_items
    ALTER COLUMN trick_id SET NOT NULL,
    ADD PRIMARY KEY (trick_list_id, trick_id),
    DROP COLUMN note,
    DROP COLUMN kind,
    DROP COLUMN id;
DROP TYPE list_item_kind;
