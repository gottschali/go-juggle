package edgesync

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

// GeocodeCache stores Nominatim answers for good, keyed by AddressHash. A
// miss is cached too (found false), so an address that resolves to nothing
// is not asked again.
type GeocodeCache interface {
	GetGeocode(ctx context.Context, hash string) (lat, lng float64, found, cached bool, err error)
	PutGeocode(ctx context.Context, hash, query string, lat, lng float64, found bool) error
}

// AddressHash is the permanent cache key of a geocoding query.
func AddressHash(query, country string) string {
	sum := sha256.Sum256([]byte(strings.ToLower(strings.Join(strings.Fields(query), " ")) + "|" + country))
	return hex.EncodeToString(sum[:])
}

// FallbackQueries lists what to ask Nominatim for an address, most
// specific first: the full text, then the last two comma-separated parts
// (usually city and region), then the last part alone. Venue names and
// street numbers are what most often defeat the geocoder.
func FallbackQueries(address string) []string {
	var parts []string
	for p := range strings.SplitSeq(address, ",") {
		if p = strings.TrimSpace(p); p != "" {
			parts = append(parts, p)
		}
	}
	if len(parts) == 0 {
		return nil
	}
	out := []string{strings.Join(parts, ", ")}
	if len(parts) > 2 {
		out = append(out, strings.Join(parts[len(parts)-2:], ", "))
	}
	if len(parts) > 1 {
		out = append(out, parts[len(parts)-1])
	}
	return out
}

// Nominatim geocodes through the public OpenStreetMap service, whose usage
// policy allows one request per second, requires an identifying
// User-Agent, and asks clients to cache results.
type Nominatim struct {
	BaseURL   string // default https://nominatim.openstreetmap.org
	UserAgent string
	Cache     GeocodeCache
	HTTP      *http.Client
	// MinInterval spaces live requests, at least a second in production.
	MinInterval time.Duration

	mu   sync.Mutex
	last time.Time
}

func (n *Nominatim) wait(ctx context.Context) error {
	n.mu.Lock()
	defer n.mu.Unlock()
	if d := n.MinInterval - time.Since(n.last); d > 0 {
		select {
		case <-time.After(d):
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	n.last = time.Now()
	return nil
}

// Lookup resolves one query, restricted to a country when given. It reads
// the cache first and caches the answer, including "nothing found".
func (n *Nominatim) Lookup(ctx context.Context, query, country string) (lat, lng float64, found bool, err error) {
	hash := AddressHash(query, country)
	if n.Cache != nil {
		la, lo, f, cached, err := n.Cache.GetGeocode(ctx, hash)
		if err != nil {
			return 0, 0, false, err
		}
		if cached {
			return la, lo, f, nil
		}
	}
	if err := n.wait(ctx); err != nil {
		return 0, 0, false, err
	}
	base := n.BaseURL
	if base == "" {
		base = "https://nominatim.openstreetmap.org"
	}
	v := url.Values{"q": {query}, "format": {"jsonv2"}, "limit": {"1"}}
	if len(country) == 2 {
		v.Set("countrycodes", country)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"/search?"+v.Encode(), nil)
	if err != nil {
		return 0, 0, false, err
	}
	req.Header.Set("User-Agent", n.UserAgent)
	client := n.HTTP
	if client == nil {
		client = &http.Client{Timeout: 30 * time.Second}
	}
	resp, err := client.Do(req)
	if err != nil {
		return 0, 0, false, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		// Not cached: a 429 or 5xx says nothing about the address.
		return 0, 0, false, fmt.Errorf("nominatim: %s", resp.Status)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return 0, 0, false, err
	}
	var hits []struct {
		Lat string `json:"lat"`
		Lon string `json:"lon"`
	}
	if err := json.Unmarshal(body, &hits); err != nil {
		return 0, 0, false, err
	}
	if len(hits) > 0 {
		lat, _ = strconv.ParseFloat(hits[0].Lat, 64)
		lng, _ = strconv.ParseFloat(hits[0].Lon, 64)
		found = true
	}
	if n.Cache != nil {
		if err := n.Cache.PutGeocode(ctx, hash, query, lat, lng, found); err != nil {
			return 0, 0, false, err
		}
	}
	return lat, lng, found, nil
}

// Geocoder resolves an address, trying fallbacks.
type Geocoder interface {
	Geocode(ctx context.Context, address, country string) (lat, lng float64, found bool, err error)
}

// Geocode tries the full address and then the progressively coarser
// FallbackQueries, returning the first hit.
func (n *Nominatim) Geocode(ctx context.Context, address, country string) (float64, float64, bool, error) {
	for _, q := range FallbackQueries(address) {
		lat, lng, found, err := n.Lookup(ctx, q, country)
		if err != nil {
			return 0, 0, false, err
		}
		if found {
			return lat, lng, true, nil
		}
	}
	return 0, 0, false, nil
}
