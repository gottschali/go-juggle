-- name: UpsertPatternRecord :exec
INSERT INTO pattern_record (siteswap_id, source, metric, jugglers, median, p75, best,
    holder, holder_country, performed_on, url, fetched_at, prop)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
ON CONFLICT (siteswap_id, source, metric, prop) DO UPDATE SET
    jugglers = EXCLUDED.jugglers, median = EXCLUDED.median, p75 = EXCLUDED.p75, best = EXCLUDED.best,
    holder = EXCLUDED.holder, holder_country = EXCLUDED.holder_country,
    performed_on = EXCLUDED.performed_on, url = EXCLUDED.url, fetched_at = EXCLUDED.fetched_at;

-- name: ListPatternRecordsForTrick :many
-- A siteswap alone doesn't say how it is juggled (Mills Mess writes 3 too),
-- so records show only on a trick that is the plain pattern: one linking to
-- its records page, or one with no name.
SELECT r.* FROM tricks t
JOIN pattern_record r ON r.siteswap_id = t.siteswap_id
WHERE t.id = sqlc.arg(trick_id) AND t.deleted_at IS NULL
  AND (t.name IS NULL OR EXISTS (
      SELECT 1 FROM trick_links l
      WHERE l.trick_id = t.id AND (l.is_public OR l.created_by = sqlc.arg(viewer)::uuid) AND starts_with(l.url, 'https://www.juggling-records.com/pattern?')
  ))
ORDER BY r.source, r.prop, r.metric;
