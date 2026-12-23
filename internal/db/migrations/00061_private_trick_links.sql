-- +goose Up
ALTER TABLE trick_links ADD COLUMN is_public boolean NOT NULL DEFAULT false,
    DROP CONSTRAINT trick_links_trick_id_kind_url_key;

-- Inventory legacy links by origin without logging URLs or labels.
-- +goose StatementBegin
DO $$
DECLARE inventory record;
BEGIN
    FOR inventory IN
        SELECT t.published_at IS NOT NULL AS published, u.is_system, l.kind, count(*) AS total
        FROM trick_links l JOIN tricks t ON t.id = l.trick_id JOIN users u ON u.id = l.created_by
        WHERE t.visibility = 'public'
        GROUP BY 1, 2, 3
    LOOP
        RAISE NOTICE 'Community links: published=%, system=%, kind=%, count=%',
            inventory.published, inventory.is_system, inventory.kind, inventory.total;
    END LOOP;
END $$;
-- +goose StatementEnd

-- Only seeded catalog material is known to have been intentionally shared.
-- The old publication path reassigned all credits to the system account.
UPDATE trick_links l SET is_public = true FROM tricks t, users u
WHERE l.trick_id = t.id AND t.visibility = 'public' AND t.published_at IS NULL
  AND l.created_by = u.id AND u.is_system;

UPDATE trick_links l SET created_by = t.published_by FROM tricks t, users u
WHERE l.trick_id = t.id AND t.published_by IS NOT NULL
  AND l.created_by = u.id AND u.is_system AND NOT l.is_public;

-- Earlier "use community version" merges left personal links on the
-- retired trick. Keep one copy per creator and destination.
WITH recovered AS (
    SELECT DISTINCT ON (t.merged_into_id, l.created_by, l.kind, l.url)
        l.id, t.merged_into_id
    FROM trick_links l JOIN tricks t ON t.id = l.trick_id
    JOIN tricks target ON target.id = t.merged_into_id
    WHERE t.deleted_at IS NOT NULL AND target.visibility = 'public'
      AND l.created_by = t.owner_id AND t.visibility = 'private' AND NOT l.is_public
      AND NOT EXISTS (SELECT FROM trick_links other
          WHERE other.trick_id = target.id AND other.created_by = l.created_by
            AND other.kind = l.kind AND other.url = l.url AND NOT other.is_public)
    ORDER BY t.merged_into_id, l.created_by, l.kind, l.url, l.created_at DESC, l.id
)
UPDATE trick_links l SET trick_id = recovered.merged_into_id
FROM recovered WHERE l.id = recovered.id;

CREATE UNIQUE INDEX trick_links_trick_id_kind_url_key ON trick_links(trick_id, kind, url) WHERE is_public;
CREATE UNIQUE INDEX trick_links_personal_key ON trick_links(trick_id, created_by, kind, url) WHERE NOT is_public;

-- +goose Down
-- Refuse rollback if it would expose or discard personal links.
-- +goose StatementBegin
DO $$ BEGIN
    IF EXISTS (SELECT FROM trick_links WHERE NOT is_public) THEN
        RAISE EXCEPTION 'Review private links before reverting link privacy';
    END IF;
END $$;
-- +goose StatementEnd
ALTER TABLE trick_links DROP COLUMN is_public;
ALTER TABLE trick_links ADD UNIQUE (trick_id, kind, url);
