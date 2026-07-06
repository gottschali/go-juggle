package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

const (
	geoAdminBaseURL = "https://api3.geo.admin.ch/rest/services/api/SearchServer"
	geoUserAgent    = "go-juggle-plz-enricher (github.com/gottschali/go-juggle)"
)

// geoResult is one locality candidate returned by geo.admin.ch for a PLZ.
type geoResult struct {
	Lat   float64 `json:"lat"`
	Lon   float64 `json:"lon"`
	Label string  `json:"label"`
}

// geoClient looks up PLZ coordinates on geo.admin.ch with a persistent
// file cache so repeated runs need no network.
type geoClient struct {
	baseURL   string
	client    *http.Client
	delay     time.Duration
	cachePath string
	cache     map[string][]geoResult
	dirty     bool
}

func newGeoClient(baseURL, cachePath string, delay time.Duration) *geoClient {
	c := &geoClient{
		baseURL:   baseURL,
		client:    &http.Client{Timeout: 10 * time.Second},
		delay:     delay,
		cachePath: cachePath,
		cache:     map[string][]geoResult{},
	}
	if cachePath != "" {
		if data, err := os.ReadFile(cachePath); err == nil {
			// a corrupt cache is not fatal, entries are refetched
			_ = json.Unmarshal(data, &c.cache)
		}
	}
	return c
}

func (c *geoClient) saveCache() error {
	if c.cachePath == "" || !c.dirty {
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(c.cachePath), 0o755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(c.cache, "", " ")
	if err != nil {
		return err
	}
	return os.WriteFile(c.cachePath, data, 0o644)
}

// locate returns the locality candidates for a PLZ, hitting the cache first.
func (c *geoClient) locate(plz string) ([]geoResult, error) {
	return c.search(plz, "zipcode")
}

// locateMunicipality searches by municipality name; used as a fallback for
// PLZ that have no zipcode entry of their own (e.g. 4000 Basel).
func (c *geoClient) locateMunicipality(town string) ([]geoResult, error) {
	return c.search(town, "gg25")
}

func (c *geoClient) search(searchText, origins string) ([]geoResult, error) {
	key := origins + ":" + searchText
	if res, ok := c.cache[key]; ok {
		return res, nil
	}
	res, err := c.fetch(searchText, origins)
	if err != nil {
		return nil, err
	}
	c.cache[key] = res
	c.dirty = true
	time.Sleep(c.delay)
	return res, nil
}

func (c *geoClient) fetch(searchText, origins string) ([]geoResult, error) {
	q := url.Values{
		"searchText": {searchText},
		"type":       {"locations"},
		"origins":    {origins},
		"sr":         {"4326"},
	}
	reqURL := c.baseURL + "?" + q.Encode()
	var lastErr error
	for attempt := range 3 {
		if attempt > 0 {
			time.Sleep(c.delay * time.Duration(1<<attempt))
		}
		results, retryable, err := c.doRequest(reqURL)
		if err == nil {
			return results, nil
		}
		lastErr = err
		if !retryable {
			break
		}
	}
	return nil, lastErr
}

func (c *geoClient) doRequest(reqURL string) (results []geoResult, retryable bool, err error) {
	req, err := http.NewRequest(http.MethodGet, reqURL, nil)
	if err != nil {
		return nil, false, err
	}
	req.Header.Set("User-Agent", geoUserAgent)
	resp, err := c.client.Do(req)
	if err != nil {
		return nil, true, err
	}
	defer func() {
		_ = resp.Body.Close()
	}()
	if resp.StatusCode >= 500 {
		return nil, true, fmt.Errorf("geo.admin.ch returned %s", resp.Status)
	}
	if resp.StatusCode != http.StatusOK {
		return nil, false, fmt.Errorf("geo.admin.ch returned %s", resp.Status)
	}
	var payload struct {
		Fuzzy   string `json:"fuzzy"`
		Results []struct {
			Attrs geoResult `json:"attrs"`
		} `json:"results"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return nil, false, err
	}
	// fuzzy results are guesses for a search term the API could not
	// resolve; treat them as "not found"
	if payload.Fuzzy == "true" {
		return nil, false, nil
	}
	for _, r := range payload.Results {
		results = append(results, r.Attrs)
	}
	return results, false, nil
}

// parseLabel extracts PLZ and town from a label like "<b>4112 - Flüh</b>".
func parseLabel(label string) (plz, town string) {
	s := stripTags(label)
	plz, town, found := strings.Cut(s, " - ")
	if !found {
		return "", strings.TrimSpace(s)
	}
	return strings.TrimSpace(plz), strings.TrimSpace(town)
}

func stripTags(s string) string {
	var b strings.Builder
	inTag := false
	for _, r := range s {
		switch {
		case r == '<':
			inTag = true
		case r == '>':
			inTag = false
		case !inTag:
			b.WriteRune(r)
		}
	}
	return strings.TrimSpace(b.String())
}

// normalizeTown makes town names comparable: lowercase, diacritics stripped.
func normalizeTown(s string) string {
	d := norm.NFD.String(strings.ToLower(strings.TrimSpace(s)))
	var b strings.Builder
	for _, r := range d {
		if unicode.Is(unicode.Mn, r) {
			continue
		}
		b.WriteRune(r)
	}
	return b.String()
}

// pickResult chooses the candidate whose town matches the CSV town,
// falling back to the first candidate. The second return value reports
// whether the town matched exactly. Panics on an empty slice.
func pickResult(results []geoResult, town string) (geoResult, bool) {
	want := normalizeTown(town)
	for _, r := range results {
		_, got := parseLabel(r.Label)
		if normalizeTown(got) == want {
			return r, true
		}
	}
	return results[0], false
}

// parseMunicipalityLabel extracts town and canton from a gg25 label like
// "<b>Basel (BS)</b>".
func parseMunicipalityLabel(label string) (town, canton string) {
	s := stripTags(label)
	town, rest, found := strings.Cut(s, " (")
	if !found {
		return strings.TrimSpace(s), ""
	}
	return strings.TrimSpace(town), strings.TrimSuffix(rest, ")")
}

// pickMunicipality returns the candidate matching town and canton exactly;
// unlike pickResult there is no fallback because municipality search is only
// used as a second guess and a wrong hit is worse than no coordinates.
func pickMunicipality(results []geoResult, town, canton string) (geoResult, bool) {
	want := normalizeTown(town)
	for _, r := range results {
		gotTown, gotCanton := parseMunicipalityLabel(r.Label)
		if normalizeTown(gotTown) == want && gotCanton == canton {
			return r, true
		}
	}
	return geoResult{}, false
}
