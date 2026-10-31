package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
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
		assert.Equal(t, c.plz, plz, "parseLabel(%q) = %q, %q; want %q, %q", c.label, plz, town, c.plz, c.town)
		assert.Equal(t, c.town, town, "parseLabel(%q) = %q, %q; want %q, %q", c.label, plz, town, c.plz, c.town)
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
		got := normalizeTown(c.in)
		assert.Equal(t, c.want, got, "normalizeTown(%q) = %q; want %q", c.in, got, c.want)
	}
}

func TestPickResult(t *testing.T) {
	results := []geoResult{
		{Lat: 1, Lon: 1, Label: "<b>4112 - Bättwil</b>"},
		{Lat: 2, Lon: 2, Label: fluhLabel},
	}
	r, exact := pickResult(results, "Flüh")
	assert.True(t, exact, "expected exact match on Flüh, got exact=%v r=%v", exact, r)
	assert.InDelta(t, 2, r.Lat, 1e-9, "expected exact match on Flüh, got exact=%v r=%v", exact, r)
	r, exact = pickResult(results, "Nowhere")
	assert.False(t, exact, "expected first-result fallback, got exact=%v r=%v", exact, r)
	assert.InDelta(t, 1, r.Lat, 1e-9, "expected first-result fallback, got exact=%v r=%v", exact, r)
}

func TestLocateRetriesAndCaches(t *testing.T) {
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if calls == 1 {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		got := r.URL.Query().Get("searchText")
		assert.Equal(t, "4112", got)
		body := fmt.Sprintf(`{"results":[{"attrs":{"lat":47.48,"lon":7.51,"label":%q}}]}`, fluhLabel)
		_, _ = w.Write([]byte(body))
	}))
	defer srv.Close()

	cachePath := filepath.Join(t.TempDir(), "cache.json")
	c := newGeoClient(srv.URL, cachePath, 0)
	res, err := c.locate("4112")
	require.NoError(t, err, "locate")
	require.Len(t, res, 1)
	require.InDelta(t, 47.48, res[0].Lat, 1e-9)
	require.Equal(t, 2, calls)
	require.NoError(t, c.saveCache(), "saveCache")

	// a fresh client with the same cache file must not hit the network
	c2 := newGeoClient(srv.URL, cachePath, 0)
	res2 := must.OK(c2.locate("4112"))(t, "locate from cache")
	require.Len(t, res2, 1)
	require.Equal(t, fluhLabel, res2[0].Label)
	require.Equal(t, 2, calls)
}

func TestLocateNonRetryableStatus(t *testing.T) {
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls++
		w.WriteHeader(http.StatusBadRequest)
	}))
	defer srv.Close()

	c := newGeoClient(srv.URL, "", 0)
	_, err := c.locate("4112")
	require.Error(t, err, "expected error on 400")
	require.Equal(t, 1, calls)
}
