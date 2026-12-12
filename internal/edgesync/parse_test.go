package edgesync

import (
	"os"
	"testing"
)

func fixture(t *testing.T, name string) string {
	t.Helper()
	b, err := os.ReadFile("testdata/" + name)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestParseMapLink(t *testing.T) {
	tests := []struct {
		name, href, addr string
		lat, lng         float64
		ok               bool
	}{
		{"loc prefix", "https://maps.google.com/maps?q=loc:40.041916,-75.189606&z=17&t=m", "", 40.041916, -75.189606, true},
		{"plain pair", "https://maps.google.com/maps?q=47.37,8.54", "", 47.37, 8.54, true},
		{"encoded pair", "https://maps.google.com/maps?q=-33.9%2C151.2", "", -33.9, 151.2, true},
		{"address", "https://maps.google.com/maps?q=Circus+Campus%2C+6452+Greene+St%2C+Philadelphia&z=17", "Circus Campus, 6452 Greene St, Philadelphia", 0, 0, false},
		{"null island is not a place", "https://maps.google.com/maps?q=0,0", "0,0", 0, 0, false},
		{"out of range", "https://maps.google.com/maps?q=95,200", "95,200", 0, 0, false},
		{"street number only", "https://maps.google.com/maps?q=12+Main+St", "12 Main St", 0, 0, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			addr, lat, lng, ok := ParseMapLink(tt.href)
			if addr != tt.addr || lat != tt.lat || lng != tt.lng || ok != tt.ok {
				t.Errorf("got (%q, %v, %v, %v), want (%q, %v, %v, %v)", addr, lat, lng, ok, tt.addr, tt.lat, tt.lng, tt.ok)
			}
		})
	}
}

func TestSeriesKey(t *testing.T) {
	same := [][]string{
		{"Weltencon 6.0", "Weltencon 5.0", "weltencon 2019"},
		{"WJF 23", "WJF 22"},
		{"Swiss Juggling Convention 2025", "Swiss Juggling Convention 2024"},
		{"25th Anniversary Juggling Festival", "26th Anniversary Juggling Festival"},
		{"18° convention di capodanno", "19° Convention di Capodanno"},
	}
	for _, group := range same {
		want := SeriesKey(group[0])
		if want == "" {
			t.Fatalf("empty key for %q", group[0])
		}
		for _, title := range group[1:] {
			if got := SeriesKey(title); got != want {
				t.Errorf("SeriesKey(%q) = %q, want %q", title, got, want)
			}
		}
	}
	if SeriesKey("EJC") == SeriesKey("Weltencon") {
		t.Error("different series share a key")
	}
	if got := SeriesKey("12345"); got != "" {
		t.Errorf("a title of digits has key %q", got)
	}
}

func TestParseEventsList(t *testing.T) {
	events := ParseEventsList(fixture(t, "events.html"))
	if len(events) != 2 {
		t.Fatalf("got %d events", len(events))
	}
	e := events[0]
	if e.ID != 6518 || e.Title != "WJF 23" || e.Country != "us" || e.SeriesKey != "wjf" {
		t.Errorf("first event = %+v", e)
	}
	if e.Start.Format("2006-01-02") != "2026-12-14" || e.End.Format("2006-01-02") != "2026-12-20" {
		t.Errorf("dates = %v to %v", e.Start, e.End)
	}
	if e.Address != "Hyatt Regency Seattle, 808 Howell Street, Seattle, Washington, 98101" {
		t.Errorf("address = %q", e.Address)
	}
	if e.Lat != nil || e.GeoSource != GeoNone {
		t.Errorf("a list row has no coordinates: %+v", e)
	}
	if events[1].Title != "18° convention di capodanno" || events[1].Country != "it" {
		t.Errorf("second event = %+v", events[1])
	}
}

func TestParseEventPage(t *testing.T) {
	e, err := ParseEventPage(6637, fixture(t, "event.html"))
	if err != nil {
		t.Fatal(err)
	}
	if e.Title != "Philadelphia Juggling Festival" || e.Country != "us" {
		t.Errorf("event = %+v", e)
	}
	if e.Start.Format("2006-01-02") != "2027-06-04" || e.End.Format("2006-01-02") != "2027-06-06" {
		t.Errorf("dates = %v to %v", e.Start, e.End)
	}
	if e.Address != "Circus Campus, 6452 Greene St, Philadelphia, PA 19119" || e.Lat != nil || e.GeoSource != GeoNone {
		t.Errorf("a text map link needs geocoding: %+v", e)
	}
	if _, err := ParseEventPage(1, "<html>nothing</html>"); err == nil {
		t.Error("a page without a title parsed")
	}
}

func TestParseFeed(t *testing.T) {
	events, err := ParseFeed([]byte(fixture(t, "feed.xml")))
	if err != nil {
		t.Fatal(err)
	}
	if len(events) != 2 {
		t.Fatalf("got %d events", len(events))
	}
	e := events[0]
	if e.ID != 6637 || e.GeoSource != GeoEdge || e.Lat == nil || *e.Lat != 40.041916 || *e.Lng != -75.189606 {
		t.Errorf("feed coordinates: %+v", e)
	}
	if e.Address != "Circus Campus, 6452 Greene St, Philadelphia, PA 19119" {
		t.Errorf("address = %q", e.Address)
	}
	if e.Start.Format("2006-01-02") != "2027-06-04" || e.End.Format("2006-01-02") != "2027-06-06" {
		t.Errorf("dates = %v to %v", e.Start, e.End)
	}
	if events[1].ID != 6636 || events[1].Lat == nil {
		t.Errorf("second item: %+v", events[1])
	}
}
