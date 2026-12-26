-- name: ListCommunityCatalog :many
-- The membership count sorts results without disclosing individual or total use.
-- One of our users counts as much as ten jugglers elsewhere (popularity).
-- sort_by is popularity (the default), name, siteswap, props or difficulty;
-- ties fall back to popularity, then the name. total counts every match, for
-- the pages.
SELECT sqlc.embed(t),
       (l.trick_id IS NOT NULL)::boolean AS in_library,
       (l.archived_at IS NOT NULL)::boolean AS archived,
       count(*) OVER () AS total
FROM tricks t
LEFT JOIN siteswaps s ON s.id = t.siteswap_id
LEFT JOIN trick_library l ON l.trick_id = t.id AND l.user_id = sqlc.arg(viewer_id)::uuid
WHERE t.visibility = 'public' AND t.deleted_at IS NULL
  AND (sqlc.arg(search)::text = ''
       OR strpos(lower(t.name), lower(sqlc.arg(search)::text)) > 0
       OR strpos(lower(s.notation), lower(sqlc.arg(search)::text)) > 0)
  AND (COALESCE(cardinality(sqlc.arg(props)::smallint[]), 0) = 0
       OR COALESCE(s.num_props, t.num_props) = ANY(sqlc.arg(props)::smallint[]))
  AND (sqlc.arg(min_difficulty)::smallint = 0 OR t.difficulty >= sqlc.arg(min_difficulty)::smallint)
  AND (sqlc.arg(max_difficulty)::smallint = 0 OR t.difficulty <= sqlc.arg(max_difficulty)::smallint)
ORDER BY CASE WHEN sqlc.arg(sort_by)::text = 'name' AND NOT sqlc.arg(descending)::boolean THEN lower(COALESCE(t.name, s.notation)) END,
         CASE WHEN sqlc.arg(sort_by)::text = 'name' AND sqlc.arg(descending)::boolean THEN lower(COALESCE(t.name, s.notation)) END DESC NULLS LAST,
         CASE WHEN sqlc.arg(sort_by)::text = 'siteswap' AND NOT sqlc.arg(descending)::boolean THEN s.notation END,
         CASE WHEN sqlc.arg(sort_by)::text = 'siteswap' AND sqlc.arg(descending)::boolean THEN s.notation END DESC NULLS LAST,
         CASE WHEN sqlc.arg(sort_by)::text = 'props' AND NOT sqlc.arg(descending)::boolean THEN COALESCE(s.num_props, t.num_props) END,
         CASE WHEN sqlc.arg(sort_by)::text = 'props' AND sqlc.arg(descending)::boolean THEN COALESCE(s.num_props, t.num_props) END DESC NULLS LAST,
         CASE WHEN sqlc.arg(sort_by)::text = 'difficulty' AND NOT sqlc.arg(descending)::boolean THEN t.difficulty END,
         CASE WHEN sqlc.arg(sort_by)::text = 'difficulty' AND sqlc.arg(descending)::boolean THEN t.difficulty END DESC NULLS LAST,
         CASE WHEN sqlc.arg(sort_by)::text = 'popularity' AND NOT sqlc.arg(descending)::boolean THEN (t.popularity + 10 * (SELECT count(*) FROM trick_library m WHERE m.trick_id = t.id AND m.user_id <> t.owner_id)) END,
         (t.popularity + 10 * (SELECT count(*) FROM trick_library m WHERE m.trick_id = t.id AND m.user_id <> t.owner_id)) DESC, (t.name IS NULL), lower(COALESCE(t.name, s.notation)), t.id
LIMIT sqlc.arg(row_limit)::int OFFSET sqlc.arg(row_offset)::int;

-- name: GetWeeklyCommunityTrick :one
-- The seed picks one of the public tricks that were public before the week
-- began, so publishing during the week cannot change the pick. Only plain
-- siteswaps for now: an unnamed trick without an animation of its own is just
-- its pattern. A named trick may need hand movements its animation does not
-- show yet (a Library of Juggling trick without one, even "5551"). Relax this
-- (or rank by recent library adds) to feature trending tricks.
WITH candidates AS (
    SELECT t.id, row_number() OVER (ORDER BY t.id) - 1 AS n, count(*) OVER () AS total
    FROM tricks t
    WHERE t.visibility = 'public' AND t.deleted_at IS NULL
      AND t.siteswap_id IS NOT NULL AND t.name IS NULL AND t.animation IS NULL
      AND COALESCE(t.published_at, t.created_at) < sqlc.arg(week_start)::timestamptz
)
SELECT sqlc.embed(t),
       (l.trick_id IS NOT NULL)::boolean AS in_library,
       (l.archived_at IS NOT NULL)::boolean AS archived
FROM candidates c
JOIN tricks t ON t.id = c.id
LEFT JOIN trick_library l ON l.trick_id = t.id AND l.user_id = sqlc.arg(viewer_id)::uuid
WHERE c.n = sqlc.arg(seed)::bigint % c.total;

-- name: ListCommunityPropCounts :many
SELECT DISTINCT COALESCE(s.num_props, t.num_props, 0)::smallint AS prop_count
FROM tricks t LEFT JOIN siteswaps s ON s.id = t.siteswap_id
WHERE t.visibility = 'public' AND t.deleted_at IS NULL AND COALESCE(s.num_props, t.num_props) > 0
ORDER BY prop_count;

-- name: AddCommunityTrickToLibrary :one
-- Take the same lock as a membership trigger, so withdrawal cannot race this add.
WITH eligible AS (
    SELECT id FROM tricks
    WHERE id = sqlc.arg(trick_id)::uuid AND visibility = 'public' AND deleted_at IS NULL
    FOR SHARE
)
INSERT INTO trick_library (user_id, trick_id, added_at)
SELECT sqlc.arg(user_id)::uuid, id, now() FROM eligible
ON CONFLICT (user_id, trick_id) DO UPDATE SET archived_at = NULL
RETURNING trick_id;

-- name: AddCommunityBasicsToLibrary :execrows
WITH eligible AS (
    SELECT t.id FROM trick_list_items i
    JOIN tricks t ON t.id = i.trick_id
    WHERE i.trick_list_id = sqlc.arg(list_id)::uuid AND i.deleted_at IS NULL
      AND t.visibility = 'public' AND t.deleted_at IS NULL
    ORDER BY t.id
    FOR SHARE OF t
)
INSERT INTO trick_library (user_id, trick_id, added_at)
SELECT sqlc.arg(user_id)::uuid, id, now() FROM eligible
ON CONFLICT (user_id, trick_id) DO UPDATE SET archived_at = NULL;
