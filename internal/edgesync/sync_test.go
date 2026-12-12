package edgesync

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

type fakeStore struct {
	events  map[int]Event
	cache   map[string][3]any // lat, lng, found
	missing []int
}

func newFakeStore() *fakeStore {
	return &fakeStore{events: map[int]Event{}, cache: map[string][3]any{}}
}

func (s *fakeStore) UpsertEvent(_ context.Context, e Event) error { s.events[e.ID] = e; return nil }
func (s *fakeStore) GetEvent(_ context.Context, id int) (Event, bool, error) {
	e, ok := s.events[id]
	return e, ok, nil
}

// NearestSeries picks the located edition closest in time, like the SQL.
func (s *fakeStore) NearestSeries(_ context.Context, key string, exclude int, start *time.Time) (float64, float64, bool, error) {
	var best *Event
	var bestGap time.Duration
	for _, e := range s.events {
		if e.SeriesKey != key || e.ID == exclude || e.Lat == nil || (e.GeoSource != GeoEdge && e.GeoSource != GeoGeocoded) {
			continue
		}
		gap := e.Start.Sub(*start)
		if gap < 0 {
			gap = -gap
		}
		if best == nil || gap < bestGap {
			e := e
			best, bestGap = &e, gap
		}
	}
	if best == nil {
		return 0, 0, false, nil
	}
	return *best.Lat, *best.Lng, true, nil
}
func (s *fakeStore) MissingIDs(context.Context) ([]int, error) { return s.missing, nil }
func (s *fakeStore) EventsToPlace(context.Context, bool) ([]Event, error) {
	var out []Event
	for _, e := range s.events {
		if e.GeoSource == GeoNone || e.GeoSource == GeoCountry || e.GeoSource == GeoInferred {
			out = append(out, e)
		}
	}
	return out, nil
}
func (s *fakeStore) GetGeocode(_ context.Context, hash string) (float64, float64, bool, bool, error) {
	c, ok := s.cache[hash]
	if !ok {
		return 0, 0, false, false, nil
	}
	return c[0].(float64), c[1].(float64), c[2].(bool), true, nil
}
func (s *fakeStore) PutGeocode(_ context.Context, hash, _ string, lat, lng float64, found bool) error {
	s.cache[hash] = [3]any{lat, lng, found}
	return nil
}

type fakeGeocoder map[string][2]float64

func (g fakeGeocoder) Geocode(_ context.Context, address, _ string) (float64, float64, bool, error) {
	c, ok := g[address]
	return c[0], c[1], ok, nil
}

func date(s string) *time.Time {
	t, _ := time.Parse("2006-01-02", s)
	return &t
}

func located(id int, title, day string, lat, lng float64, src string) Event {
	return Event{ID: id, Title: title, SeriesKey: SeriesKey(title), Start: date(day), Lat: &lat, Lng: &lng, GeoSource: src}
}

func TestPlaceChain(t *testing.T) {
	ctx := context.Background()
	store := newFakeStore()
	store.events[1] = located(1, "Weltencon 4.0", "2023-04-01", 54.79, 9.43, GeoGeocoded)
	store.events[2] = located(2, "Weltencon 5.0", "2025-04-01", 53.55, 10.0, GeoEdge)
	s := &Syncer{Store: store, Geocode: fakeGeocoder{"Venue, Town": {47.0, 8.0}}}

	t.Run("edge coordinates are kept without geocoding", func(t *testing.T) {
		e := located(9, "X", "2026-01-01", 1, 2, GeoEdge)
		e.Address = "Venue, Town"
		got, err := s.Place(ctx, e)
		if err != nil || *got.Lat != 1 || got.GeoSource != GeoEdge {
			t.Errorf("got %+v, %v", got, err)
		}
	})
	t.Run("address is geocoded", func(t *testing.T) {
		got, _ := s.Place(ctx, Event{ID: 3, Title: "Alps Fest", SeriesKey: "alps fest", Address: "Venue, Town", Start: date("2026-07-01")})
		if got.GeoSource != GeoGeocoded || *got.Lat != 47.0 {
			t.Errorf("got %+v", got)
		}
	})
	t.Run("series edition closest in time is inferred", func(t *testing.T) {
		got, _ := s.Place(ctx, Event{ID: 6, Title: "Weltencon 6.0", SeriesKey: "weltencon", Address: "unknown", Start: date("2026-04-01")})
		if got.GeoSource != GeoInferred || *got.Lat != 53.55 || !got.Approximate() {
			t.Errorf("got %+v", got)
		}
	})
	t.Run("an inferred pin is not a source for another", func(t *testing.T) {
		store.events[6] = located(6, "Weltencon 6.0", "2026-04-01", 53.55, 10.0, GeoInferred)
		store.events[7] = located(7, "Lonely Con", "2026-04-01", 1, 1, GeoInferred)
		got, _ := s.Place(ctx, Event{ID: 8, Title: "Lonely Con 2", SeriesKey: "lonely con", Country: "ch", Start: date("2027-04-01")})
		if got.GeoSource != GeoCountry {
			t.Errorf("got %+v", got)
		}
	})
	t.Run("country centroid, then nothing", func(t *testing.T) {
		got, _ := s.Place(ctx, Event{ID: 4, Title: "Nowhere", SeriesKey: "nowhere", Country: "ch"})
		if got.GeoSource != GeoCountry || !got.Approximate() {
			t.Errorf("got %+v", got)
		}
		got, _ = s.Place(ctx, Event{ID: 5, Title: "Nowhere", SeriesKey: "nowhere", Country: "xx"})
		if got.GeoSource != GeoNone || got.Lat != nil {
			t.Errorf("got %+v", got)
		}
	})
}

func TestKeepDoesNotEraseBetterData(t *testing.T) {
	old := located(1, "Con", "2026-01-01", 10, 20, GeoGeocoded)
	old.Address, old.Country = "Hall, Town", "ch"

	// A feed item without country keeps it; a list row with the same address keeps the pin.
	fresh := Event{ID: 1, Title: "Con", Address: "Hall, Town", GeoSource: GeoNone}
	got := keep(old, true, fresh)
	if got.Country != "ch" || got.Lat == nil || got.GeoSource != GeoGeocoded {
		t.Errorf("got %+v", got)
	}
	// A changed address drops the stale pin so it is placed again.
	fresh.Address = "Other Hall, Elsewhere"
	if got := keep(old, true, fresh); got.Lat != nil {
		t.Errorf("stale pin kept: %+v", got)
	}
	// Coordinates from Edge win.
	lat := 1.0
	fresh.Lat, fresh.Lng, fresh.GeoSource = &lat, &lat, GeoEdge
	if got := keep(old, true, fresh); *got.Lat != 1 {
		t.Errorf("got %+v", got)
	}
}

func TestPlaceAllUpgradesAfterBackfill(t *testing.T) {
	store := newFakeStore()
	store.events[1] = located(1, "Weltencon 5.0", "2025-04-01", 53.55, 10.0, GeoEdge)
	store.events[2] = Event{ID: 2, Title: "Weltencon 6.0", SeriesKey: "weltencon", Start: date("2026-04-01"), GeoSource: GeoNone, Address: "x"}
	s := &Syncer{Store: store, Geocode: fakeGeocoder{}}
	if err := s.PlaceAll(context.Background(), false, 0); err != nil {
		t.Fatal(err)
	}
	if e := store.events[2]; e.GeoSource != GeoInferred || *e.Lat != 53.55 {
		t.Errorf("got %+v", e)
	}
}

func TestFetcherAllowListAndRobots(t *testing.T) {
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		if r.Header.Get("User-Agent") == "" {
			t.Error("request without a User-Agent")
		}
		switch r.URL.Path {
		case "/robots.txt":
			_, _ = w.Write([]byte("User-agent: *\nDisallow: /user.php\nDisallow: /*Country=\nDisallow: /*?*=&\n"))
		default:
			_, _ = w.Write([]byte("ok " + r.URL.RequestURI()))
		}
	}))
	defer srv.Close()
	f := &Fetcher{BaseURL: srv.URL, UserAgent: "test/1"}
	ctx := context.Background()

	if b, err := f.Fetch(ctx, "/event.php?EventID=5"); err != nil || !strings.HasPrefix(string(b), "ok /event.php") {
		t.Fatalf("allowed fetch: %q %v", b, err)
	}
	before := hits.Load()
	for _, p := range []string{"/user.php?UserID=1", "/connection.php", "/profile.php?UserID=1", "https://evil.example/event.php", "/events.php?Country=ch", "/events.php?Region=&TimeFrame=2020"} {
		if _, err := f.Fetch(ctx, p); err == nil {
			t.Errorf("fetched %s", p)
		}
	}
	if hits.Load() != before {
		t.Error("a refused path still reached the server")
	}
	if _, err := f.Fetch(ctx, "/events.php?TimeFrame=2020"); err != nil {
		t.Errorf("a plain year filter is allowed: %v", err)
	}
}

func TestFetcherStopsOnForbidden(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/robots.txt" {
			http.NotFound(w, r)
			return
		}
		w.WriteHeader(http.StatusForbidden)
	}))
	defer srv.Close()
	f := &Fetcher{BaseURL: srv.URL, UserAgent: "test/1"}
	if _, err := f.Fetch(context.Background(), "/event.php?EventID=1"); err == nil {
		t.Error("a 403 was not an error")
	}
}

func TestRobots(t *testing.T) {
	rules := ParseRobots("User-agent: Bingbot\nDisallow: /\n\nUser-agent: *\nDisallow: /user.php\nAllow: /user.php?public\nDisallow: /*.pdf$\n")
	for path, want := range map[string]bool{
		"/event.php?EventID=1": true, "/user.php?UserID=2": false, "/user.php?public": true,
		"/a/b.pdf": false, "/a/b.pdf?x": true,
	} {
		if got := RobotsAllows(rules, path); got != want {
			t.Errorf("RobotsAllows(%q) = %v, want %v", path, got, want)
		}
	}
}

func TestNominatimCachesPermanently(t *testing.T) {
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.Header.Get("User-Agent") != "test/1" {
			t.Error("User-Agent not sent")
		}
		if strings.Contains(r.URL.Query().Get("q"), "Nowhere") {
			_, _ = w.Write([]byte("[]"))
			return
		}
		_, _ = w.Write([]byte(`[{"lat":"46.95","lon":"7.45"}]`))
	}))
	defer srv.Close()
	n := &Nominatim{BaseURL: srv.URL, UserAgent: "test/1", Cache: newFakeStore()}
	ctx := context.Background()

	for range 2 {
		lat, lng, found, err := n.Lookup(ctx, "Bern, Switzerland", "ch")
		if err != nil || !found || lat != 46.95 || lng != 7.45 {
			t.Fatalf("got %v %v %v %v", lat, lng, found, err)
		}
	}
	for range 2 {
		if _, _, found, err := n.Lookup(ctx, "Nowhere Land", ""); err != nil || found {
			t.Fatalf("a miss: %v %v", found, err)
		}
	}
	if calls.Load() != 2 {
		t.Errorf("%d requests, want 2: hits and misses are both cached", calls.Load())
	}
	// Geocode walks the fallbacks: the full address misses, the last parts hit.
	n.Cache = newFakeStore()
	calls.Store(0)
	if _, _, found, err := n.Geocode(ctx, "Nowhere Hall, 1 Rue, Paris", "fr"); err != nil || !found {
		t.Errorf("fallback: %v %v", found, err)
	}
}

func TestNominatimErrorsAreNotCached(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer srv.Close()
	cache := newFakeStore()
	n := &Nominatim{BaseURL: srv.URL, UserAgent: "test/1", Cache: cache}
	if _, _, _, err := n.Lookup(context.Background(), "Bern", ""); err == nil || errors.Is(err, context.Canceled) {
		t.Fatalf("err = %v", err)
	}
	if len(cache.cache) != 0 {
		t.Error("a 429 was cached as a miss")
	}
}

func TestFallbackQueriesAndHash(t *testing.T) {
	got := FallbackQueries("Circus Campus, 6452 Greene St, Philadelphia, PA 19119")
	want := []string{"Circus Campus, 6452 Greene St, Philadelphia, PA 19119", "Philadelphia, PA 19119", "PA 19119"}
	if strings.Join(got, "|") != strings.Join(want, "|") {
		t.Errorf("got %q", got)
	}
	if FallbackQueries("  ") != nil {
		t.Error("blank address has queries")
	}
	if AddressHash("Bern,  Switzerland", "ch") != AddressHash("bern, switzerland", "ch") {
		t.Error("hash is case or spacing sensitive")
	}
	if AddressHash("Bern", "ch") == AddressHash("Bern", "de") {
		t.Error("hash ignores the country")
	}
}
