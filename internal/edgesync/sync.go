package edgesync

import (
	"context"
	"errors"
	"fmt"
	"log"
	"time"
)

// Store is the index's persistence. cmd/edgesync backs it with Postgres;
// tests use a fake.
type Store interface {
	GeocodeCache
	UpsertEvent(ctx context.Context, e Event) error
	GetEvent(ctx context.Context, id int) (Event, bool, error)
	// NearestSeries returns the coordinates of the located (edge or
	// geocoded) edition of the series closest in time to start.
	NearestSeries(ctx context.Context, seriesKey string, excludeID int, start *time.Time) (lat, lng float64, ok bool, err error)
	MissingIDs(ctx context.Context) ([]int, error)
	EventsToPlace(ctx context.Context, attendedOnly bool) ([]Event, error)
}

// Syncer runs the index jobs. Each is safe to repeat.
type Syncer struct {
	Store   Store
	Fetcher *Fetcher
	Geocode Geocoder
	Now     func() time.Time
	Log     *log.Logger
}

func (s *Syncer) logf(format string, args ...any) {
	if s.Log != nil {
		s.Log.Printf(format, args...)
	}
}

// Place settles where an event is, trying in order: coordinates Edge gave
// (already on e), the geocoded address, another edition of the series, and
// the country centroid. It only upgrades: an event that already has Edge
// coordinates is left alone.
func (s *Syncer) Place(ctx context.Context, e Event) (Event, error) {
	if e.GeoSource == GeoEdge && e.Lat != nil {
		return e, nil
	}
	set := func(lat, lng float64, src string) Event {
		e.Lat, e.Lng, e.GeoSource = &lat, &lng, src
		return e
	}
	if e.Address != "" && s.Geocode != nil {
		lat, lng, found, err := s.Geocode.Geocode(ctx, e.Address, e.Country)
		if err != nil {
			if ctx.Err() != nil {
				return e, err
			}
			s.logf("event %d: geocoding failed: %v", e.ID, err)
		} else if found {
			return set(lat, lng, GeoGeocoded), nil
		}
	}
	if e.SeriesKey != "" {
		lat, lng, ok, err := s.Store.NearestSeries(ctx, e.SeriesKey, e.ID, e.Start)
		if err != nil {
			return e, err
		}
		if ok {
			return set(lat, lng, GeoInferred), nil
		}
	}
	if lat, lng, ok := CountryCentroid(e.Country); ok {
		return set(lat, lng, GeoCountry), nil
	}
	e.Lat, e.Lng, e.GeoSource = nil, nil, GeoNone
	return e, nil
}

// keep merges a freshly parsed event over what the index has, so a feed
// item (no country) or a list row (no coordinates) never erases better data.
func keep(old Event, ok bool, fresh Event) Event {
	if !ok {
		return fresh
	}
	if fresh.Country == "" {
		fresh.Country = old.Country
	}
	if fresh.Lat == nil && old.Lat != nil && old.GeoSource != GeoNone &&
		(fresh.Address == old.Address || fresh.Address == "" || old.GeoSource == GeoEdge) {
		fresh.Lat, fresh.Lng, fresh.GeoSource = old.Lat, old.Lng, old.GeoSource
		if fresh.Address == "" {
			fresh.Address = old.Address
		}
	}
	return fresh
}

func (s *Syncer) save(ctx context.Context, e Event) error {
	old, ok, err := s.Store.GetEvent(ctx, e.ID)
	if err != nil {
		return err
	}
	return s.Store.UpsertEvent(ctx, keep(old, ok, e))
}

// Backfill walks the events list of each time frame ("2024", "Past",
// "Future") and indexes every row. Rows carry address text but no
// coordinates; Placing happens in PlaceAll, so a backfill is cheap.
func (s *Syncer) Backfill(ctx context.Context, frames []string) error {
	for _, frame := range frames {
		body, err := s.Fetcher.Fetch(ctx, "/events.php?TimeFrame="+frame)
		if err != nil {
			return fmt.Errorf("time frame %s: %w", frame, err)
		}
		rows := ParseEventsList(string(body))
		for _, e := range rows {
			if err := s.save(ctx, e); err != nil {
				return err
			}
		}
		s.logf("time frame %s: %d events", frame, len(rows))
	}
	return nil
}

// FillMissing fetches event.php for every attended id the index lacks. An
// id whose page is gone is skipped, not retried forever: it stays missing
// and the next run asks again, which costs one request per run.
func (s *Syncer) FillMissing(ctx context.Context, limit int) error {
	ids, err := s.Store.MissingIDs(ctx)
	if err != nil {
		return err
	}
	if limit > 0 && len(ids) > limit {
		ids = ids[:limit]
	}
	for _, id := range ids {
		body, err := s.Fetcher.Fetch(ctx, fmt.Sprintf("/event.php?EventID=%d", id))
		if err != nil {
			var se *StatusError
			if errors.As(err, &se) && se.Gone() {
				s.logf("event %d: gone (%d)", id, se.Status)
				continue
			}
			return err
		}
		e, err := ParseEventPage(id, string(body))
		if err != nil {
			s.logf("event %d: %v", id, err)
			continue
		}
		if e, err = s.Place(ctx, e); err != nil {
			return err
		}
		if err := s.save(ctx, e); err != nil {
			return err
		}
		s.logf("event %d: %s (%s)", id, e.Title, e.GeoSource)
	}
	return nil
}

// Feed indexes the latest-events RSS feed, whose items usually carry
// coordinates.
func (s *Syncer) Feed(ctx context.Context) error {
	body, err := s.Fetcher.Fetch(ctx, "/feeds/latestevents.xml")
	if err != nil {
		return err
	}
	events, err := ParseFeed(body)
	if err != nil {
		return err
	}
	for _, e := range events {
		if e, err = s.Place(ctx, e); err != nil {
			return err
		}
		if err := s.save(ctx, e); err != nil {
			return err
		}
	}
	s.logf("feed: %d events", len(events))
	return nil
}

// PlaceAll geocodes indexed events that still have no exact place: the
// ones nothing placed and the ones only a centroid or a guess did. By
// default only events someone attends, since the geocoder is the slow part.
// It runs after a backfill, when series editions are all known.
func (s *Syncer) PlaceAll(ctx context.Context, attendedOnly bool, limit int) error {
	events, err := s.Store.EventsToPlace(ctx, attendedOnly)
	if err != nil {
		return err
	}
	if limit > 0 && len(events) > limit {
		events = events[:limit]
	}
	n := 0
	for _, e := range events {
		placed, err := s.Place(ctx, e)
		if err != nil {
			return err
		}
		if samePlace(placed, e) {
			continue
		}
		if err := s.Store.UpsertEvent(ctx, placed); err != nil {
			return err
		}
		n++
	}
	s.logf("placed %d of %d events", n, len(events))
	return nil
}

func samePlace(a, b Event) bool {
	if a.GeoSource != b.GeoSource || (a.Lat == nil) != (b.Lat == nil) {
		return false
	}
	return a.Lat == nil || (*a.Lat == *b.Lat && *a.Lng == *b.Lng)
}
