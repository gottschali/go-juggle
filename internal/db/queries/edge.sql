-- name: UpsertEdgeAttendance :execrows
-- One row per (user, event). A reimport updates role and hidden and never
-- removes anything; DeleteEdgeAttendanceNotIn is the only delete. An
-- unchanged row is not touched, so the count is what actually changed.
INSERT INTO edge_attendance (user_id, edge_event_id, role, hidden)
VALUES (sqlc.arg(user_id), sqlc.arg(edge_event_id), sqlc.arg(role), sqlc.arg(hidden))
ON CONFLICT (user_id, edge_event_id) DO UPDATE
SET role = EXCLUDED.role, hidden = EXCLUDED.hidden, updated_at = now()
WHERE (edge_attendance.role, edge_attendance.hidden) IS DISTINCT FROM (EXCLUDED.role, EXCLUDED.hidden);

-- name: DeleteEdgeAttendanceNotIn :execrows
DELETE FROM edge_attendance
WHERE user_id = sqlc.arg(user_id) AND NOT (edge_event_id = ANY(sqlc.arg(event_ids)::int[]));

-- name: CountEdgeAttendance :one
SELECT count(*)::int AS total,
       count(e.edge_event_id)::int AS indexed,
       count(e.latitude)::int AS placed
FROM edge_attendance a
LEFT JOIN edge_event e USING (edge_event_id)
WHERE a.user_id = $1;

-- name: ListEdgePins :many
SELECT a.edge_event_id, a.role, a.hidden, e.title, e.start_date, e.end_date,
       e.address, e.latitude::float8 AS latitude, e.longitude::float8 AS longitude,
       e.geo_source
FROM edge_attendance a
JOIN edge_event e USING (edge_event_id)
WHERE a.user_id = $1 AND e.latitude IS NOT NULL
ORDER BY e.start_date DESC NULLS LAST, a.edge_event_id;

-- name: UpsertEdgeEvent :exec
INSERT INTO edge_event (
    edge_event_id, title, start_date, end_date, country, address,
    latitude, longitude, geo_source, series_key, fetched_at
) VALUES (
    sqlc.arg(edge_event_id), sqlc.arg(title), sqlc.narg(start_date), sqlc.narg(end_date),
    sqlc.arg(country), sqlc.arg(address), sqlc.narg(latitude), sqlc.narg(longitude),
    sqlc.arg(geo_source), sqlc.arg(series_key), sqlc.arg(fetched_at)
)
ON CONFLICT (edge_event_id) DO UPDATE SET
    title = EXCLUDED.title, start_date = EXCLUDED.start_date, end_date = EXCLUDED.end_date,
    country = CASE WHEN EXCLUDED.country = '' THEN edge_event.country ELSE EXCLUDED.country END,
    address = EXCLUDED.address, latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude,
    geo_source = EXCLUDED.geo_source, series_key = EXCLUDED.series_key,
    fetched_at = EXCLUDED.fetched_at;

-- name: GetEdgeEvent :one
SELECT edge_event_id, title, start_date, end_date, country, address, latitude, longitude,
       geo_source, series_key, fetched_at
FROM edge_event WHERE edge_event_id = $1;

-- name: ListEdgeEventIDs :many
SELECT edge_event_id FROM edge_event;

-- name: ListMissingEdgeEventIDs :many
-- Attended ids the index lacks: what cmd/edgesync fill fetches.
SELECT DISTINCT a.edge_event_id FROM edge_attendance a
WHERE NOT EXISTS (SELECT 1 FROM edge_event e WHERE e.edge_event_id = a.edge_event_id)
ORDER BY a.edge_event_id;

-- name: ListEdgeEventsToPlace :many
-- Events without an exact place: nothing found yet, a country centroid, or
-- a guess from another edition. Geocoding is cached, so a retry is cheap.
SELECT e.edge_event_id, e.title, e.start_date, e.end_date, e.country, e.address, e.latitude,
       e.longitude, e.geo_source, e.series_key, e.fetched_at
FROM edge_event e
WHERE e.geo_source IN ('none', 'country', 'inferred')
    AND (NOT sqlc.arg(attended_only)::boolean
         OR EXISTS (SELECT 1 FROM edge_attendance a WHERE a.edge_event_id = e.edge_event_id))
ORDER BY e.edge_event_id;

-- name: NearestSeriesEdition :one
-- The located edition of a series closest in time to the given date, used
-- to infer where an edition without a known place was held.
SELECT latitude::float8 AS latitude, longitude::float8 AS longitude
FROM edge_event
WHERE series_key = sqlc.arg(series_key) AND edge_event_id <> sqlc.arg(edge_event_id)
    AND geo_source IN ('edge', 'geocoded')
ORDER BY abs(coalesce(start_date, DATE '2000-01-01') - coalesce(sqlc.narg(start_date)::date, DATE '2000-01-01')), edge_event_id
LIMIT 1;

-- name: GetEdgeGeocode :one
SELECT latitude, longitude FROM edge_geocode_cache WHERE address_hash = $1;

-- name: PutEdgeGeocode :exec
INSERT INTO edge_geocode_cache (address_hash, query, latitude, longitude, fetched_at)
VALUES (sqlc.arg(address_hash), sqlc.arg(query), sqlc.narg(latitude), sqlc.narg(longitude), sqlc.arg(fetched_at))
ON CONFLICT (address_hash) DO NOTHING;
