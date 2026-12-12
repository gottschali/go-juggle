package edgesync

import (
	"context"
	"errors"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// PGStore is the Postgres-backed Store.
type PGStore struct {
	Q   *dbgen.Queries
	Now func() time.Time
}

func (s PGStore) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

func dateOf(t *time.Time) pgtype.Date {
	if t == nil {
		return pgtype.Date{}
	}
	return pgtype.Date{Time: *t, Valid: true}
}

func floatOf(f *float64) pgtype.Float8 {
	if f == nil {
		return pgtype.Float8{}
	}
	return pgtype.Float8{Float64: *f, Valid: true}
}

// UpsertEvent stores an event, replacing what the index had.
func (s PGStore) UpsertEvent(ctx context.Context, e Event) error {
	src := e.GeoSource
	if e.Lat == nil || e.Lng == nil {
		e.Lat, e.Lng, src = nil, nil, GeoNone
	}
	return s.Q.UpsertEdgeEvent(ctx, dbgen.UpsertEdgeEventParams{
		EdgeEventID: int32(e.ID), Title: e.Title, StartDate: dateOf(e.Start), EndDate: dateOf(e.End),
		Country: e.Country, Address: e.Address, Latitude: floatOf(e.Lat), Longitude: floatOf(e.Lng),
		GeoSource: src, SeriesKey: e.SeriesKey,
		FetchedAt: pgtype.Timestamptz{Time: s.now(), Valid: true},
	})
}

func fromRow(id int32, title string, start, end pgtype.Date, country, address string, lat, lng pgtype.Float8, src, series string) Event {
	e := Event{ID: int(id), Title: title, Country: country, Address: address, GeoSource: src, SeriesKey: series}
	if start.Valid {
		e.Start = &start.Time
	}
	if end.Valid {
		e.End = &end.Time
	}
	if lat.Valid && lng.Valid {
		e.Lat, e.Lng = &lat.Float64, &lng.Float64
	}
	return e
}

// GetEvent returns one indexed event.
func (s PGStore) GetEvent(ctx context.Context, id int) (Event, bool, error) {
	r, err := s.Q.GetEdgeEvent(ctx, int32(id))
	if errors.Is(err, pgx.ErrNoRows) {
		return Event{}, false, nil
	}
	if err != nil {
		return Event{}, false, err
	}
	return fromRow(r.EdgeEventID, r.Title, r.StartDate, r.EndDate, r.Country, r.Address, r.Latitude, r.Longitude, r.GeoSource, r.SeriesKey), true, nil
}

// NearestSeries finds the located edition of a series closest in time.
func (s PGStore) NearestSeries(ctx context.Context, seriesKey string, excludeID int, start *time.Time) (float64, float64, bool, error) {
	r, err := s.Q.NearestSeriesEdition(ctx, dbgen.NearestSeriesEditionParams{
		SeriesKey: seriesKey, EdgeEventID: int32(excludeID), StartDate: dateOf(start),
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, 0, false, nil
	}
	return r.Latitude, r.Longitude, err == nil, err
}

// MissingIDs lists attended ids the index lacks.
func (s PGStore) MissingIDs(ctx context.Context) ([]int, error) {
	ids, err := s.Q.ListMissingEdgeEventIDs(ctx)
	out := make([]int, len(ids))
	for i, id := range ids {
		out[i] = int(id)
	}
	return out, err
}

// EventsToPlace lists events without an exact place.
func (s PGStore) EventsToPlace(ctx context.Context, attendedOnly bool) ([]Event, error) {
	rows, err := s.Q.ListEdgeEventsToPlace(ctx, attendedOnly)
	out := make([]Event, len(rows))
	for i, r := range rows {
		out[i] = fromRow(r.EdgeEventID, r.Title, r.StartDate, r.EndDate, r.Country, r.Address, r.Latitude, r.Longitude, r.GeoSource, r.SeriesKey)
	}
	return out, err
}

// GetGeocode reads a cached geocoding answer.
func (s PGStore) GetGeocode(ctx context.Context, hash string) (lat, lng float64, found, cached bool, err error) {
	r, err := s.Q.GetEdgeGeocode(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, 0, false, false, nil
	}
	if err != nil {
		return 0, 0, false, false, err
	}
	return r.Latitude.Float64, r.Longitude.Float64, r.Latitude.Valid, true, nil
}

// PutGeocode caches a geocoding answer, a miss included.
func (s PGStore) PutGeocode(ctx context.Context, hash, query string, lat, lng float64, found bool) error {
	p := dbgen.PutEdgeGeocodeParams{AddressHash: hash, Query: query, FetchedAt: pgtype.Timestamptz{Time: s.now(), Valid: true}}
	if found {
		p.Latitude, p.Longitude = pgtype.Float8{Float64: lat, Valid: true}, pgtype.Float8{Float64: lng, Valid: true}
	}
	return s.Q.PutEdgeGeocode(ctx, p)
}
