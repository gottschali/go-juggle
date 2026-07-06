package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
)

const fluhLabel = "<b>4112 - Flüh</b>"

func TestParseLabel(t *testing.T) {
	cases := []struct {
		label, plz, town string
	}{
		{fluhLabel, "4112", "Flüh"},
		{"<b>2024 - St-Aubin-Sauges</b>", "2024", "St-Aubin-Sauges"},
		{"plain", "", "plain"},
		{"", "", ""},
	}
	for _, c := range cases {
		plz, town := parseLabel(c.label)
		if plz != c.plz || town != c.town {
			t.Errorf("parseLabel(%q) = %q, %q; want %q, %q", c.label, plz, town, c.plz, c.town)
		}
	}
}

func TestNormalizeTown(t *testing.T) {
	cases := []struct{ in, want string }{
		{"Flüh", "fluh"},
		{"Genève", "geneve"},
		{"  Zürich ", "zurich"},
		{"Bättwil", "battwil"},
	}
	for _, c := range cases {
		if got := normalizeTown(c.in); got != c.want {
			t.Errorf("normalizeTown(%q) = %q; want %q", c.in, got, c.want)
		}
	}
}

func TestPickResult(t *testing.T) {
	results := []geoResult{
		{Lat: 1, Lon: 1, Label: "<b>4112 - Bättwil</b>"},
		{Lat: 2, Lon: 2, Label: fluhLabel},
	}
	r, exact := pickResult(results, "Flüh")
	if !exact || r.Lat != 2 {
		t.Errorf("expected exact match on Flüh, got exact=%v r=%v", exact, r)
	}
	r, exact = pickResult(results, "Nowhere")
	if exact || r.Lat != 1 {
		t.Errorf("expected first-result fallback, got exact=%v r=%v", exact, r)
	}
}

func TestLocateRetriesAndCaches(t *testing.T) {
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if calls == 1 {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		if got := r.URL.Query().Get("searchText"); got != "4112" {
			t.Errorf("unexpected searchText %q", got)
		}
		body := fmt.Sprintf(`{"results":[{"attrs":{"lat":47.48,"lon":7.51,"label":%q}}]}`, fluhLabel)
		_, _ = w.Write([]byte(body))
	}))
	defer srv.Close()

	cachePath := filepath.Join(t.TempDir(), "cache.json")
	c := newGeoClient(srv.URL, cachePath, 0)
	res, err := c.locate("4112")
	if err != nil {
		t.Fatalf("locate: %v", err)
	}
	if len(res) != 1 || res[0].Lat != 47.48 {
		t.Fatalf("unexpected results %v", res)
	}
	if calls != 2 {
		t.Fatalf("expected 1 retry (2 calls), got %d", calls)
	}
	if err := c.saveCache(); err != nil {
		t.Fatalf("saveCache: %v", err)
	}

	// a fresh client with the same cache file must not hit the network
	c2 := newGeoClient(srv.URL, cachePath, 0)
	res2, err := c2.locate("4112")
	if err != nil {
		t.Fatalf("locate from cache: %v", err)
	}
	if len(res2) != 1 || res2[0].Label != fluhLabel {
		t.Fatalf("unexpected cached results %v", res2)
	}
	if calls != 2 {
		t.Fatalf("cache miss: server was called again (%d calls)", calls)
	}
}

func TestLocateNonRetryableStatus(t *testing.T) {
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls++
		w.WriteHeader(http.StatusBadRequest)
	}))
	defer srv.Close()

	c := newGeoClient(srv.URL, "", 0)
	if _, err := c.locate("4112"); err == nil {
		t.Fatal("expected error on 400")
	}
	if calls != 1 {
		t.Fatalf("400 must not be retried, got %d calls", calls)
	}
}
