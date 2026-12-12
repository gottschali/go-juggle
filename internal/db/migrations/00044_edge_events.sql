-- +goose Up
-- Juggling Edge (jugglingedge.com) event index and each user's imported
-- attendance. The index is shared and filled by cmd/edgesync; attendance is
-- per user, private, and kept apart from practice sessions so it never
-- touches practice stats, streaks, or the public map.
CREATE TABLE edge_event (
    edge_event_id integer PRIMARY KEY,
    title         text NOT NULL,
    start_date    date,
    end_date      date,
    -- Lower-case ISO 3166 code from Edge's region links; empty when unknown.
    country       text NOT NULL DEFAULT '',
    address       text NOT NULL DEFAULT '',
    latitude      double precision,
    longitude     double precision,
    -- edge: coordinates in Edge's map link. geocoded: Nominatim.
    -- inferred: borrowed from another year of the same series (approximate).
    -- country: country centroid (approximate). none: nothing found yet.
    geo_source    text NOT NULL CHECK (geo_source IN ('edge', 'geocoded', 'inferred', 'country', 'none')),
    -- Title with digits stripped, shared by the yearly editions of a series.
    series_key    text NOT NULL,
    fetched_at    timestamptz NOT NULL,
    CHECK ((latitude IS NULL) = (longitude IS NULL)),
    CHECK ((geo_source = 'none') = (latitude IS NULL)),
    CHECK (latitude IS NULL OR (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180))
);
CREATE INDEX edge_event_series_idx ON edge_event (series_key, start_date DESC);

-- Nominatim answers, kept for good (its usage policy asks for caching). A
-- row without coordinates remembers an address that found nothing.
CREATE TABLE edge_geocode_cache (
    address_hash text PRIMARY KEY,
    query        text NOT NULL,
    latitude     double precision,
    longitude    double precision,
    fetched_at   timestamptz NOT NULL,
    CHECK ((latitude IS NULL) = (longitude IS NULL))
);

-- No foreign key to edge_event: a user can import ids the index has not
-- reached yet, and the pin appears once cmd/edgesync indexes the event.
CREATE TABLE edge_attendance (
    user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    edge_event_id integer NOT NULL,
    role          text NOT NULL CHECK (role IN ('organiser', 'attendee', 'other')),
    -- The user hid this event on Edge (and chose to import it anyway).
    hidden        boolean NOT NULL DEFAULT false,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, edge_event_id)
);
CREATE INDEX edge_attendance_event_idx ON edge_attendance (edge_event_id);

-- +goose Down
DROP TABLE edge_attendance;
DROP TABLE edge_geocode_cache;
DROP TABLE edge_event;
