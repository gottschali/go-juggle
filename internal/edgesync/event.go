// Package edgesync keeps a local index of Juggling Edge (jugglingedge.com)
// events: what the event pages, the events list and the latest-events feed
// say, and where each event took place. It only ever reads event data. It
// never touches user pages, profiles or logins, which Edge's robots.txt
// disallows and which carry personal data.
package edgesync

import (
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
)

// Geo sources, stored in edge_event.geo_source.
const (
	GeoEdge     = "edge"     // coordinates in Edge's own map link
	GeoGeocoded = "geocoded" // Nominatim, from the address text
	GeoInferred = "inferred" // another edition of the same series (approximate)
	GeoCountry  = "country"  // country centroid (approximate)
	GeoNone     = "none"
)

// Event is one row of the local event index.
type Event struct {
	ID         int
	Title      string
	Start, End *time.Time
	Country    string // lower-case ISO code, "" when unknown
	Address    string
	Lat, Lng   *float64
	GeoSource  string
	SeriesKey  string
}

// Approximate reports whether the pin is a guess rather than the venue.
func (e Event) Approximate() bool { return e.GeoSource == GeoInferred || e.GeoSource == GeoCountry }

var (
	ordinalDigits = regexp.MustCompile(`\d+(?:st|nd|rd|th|\.)?`)
	// Roman numerals and "edition" words are deliberately kept: they are
	// rare enough, and stripping them would merge unrelated series.
	nonLetters = regexp.MustCompile(`[^\p{L}]+`)
)

// SeriesKey is the title with digits (years, edition numbers) removed, so
// "Weltencon 6.0" and "Weltencon 5.0" share a key.
func SeriesKey(title string) string {
	s := strings.ToLower(title)
	s = ordinalDigits.ReplaceAllString(s, " ")
	s = nonLetters.ReplaceAllString(s, " ")
	return strings.TrimFunc(strings.Join(strings.Fields(s), " "), unicode.IsSpace)
}

var numberedCoords = regexp.MustCompile(`^\s*(?:loc:)?\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$`)

// ParseMapLink reads the target of Edge's "Where" link. A q parameter of
// "lat,lng" or "loc:lat,lng" yields coordinates; anything else is address
// text to geocode.
func ParseMapLink(href string) (address string, lat, lng float64, ok bool) {
	u, err := url.Parse(strings.TrimSpace(href))
	if err != nil {
		return "", 0, 0, false
	}
	q := u.Query().Get("q")
	if q == "" {
		q = u.Query().Get("query")
	}
	if m := numberedCoords.FindStringSubmatch(q); m != nil {
		la, _ := strconv.ParseFloat(m[1], 64)
		lo, _ := strconv.ParseFloat(m[2], 64)
		if la >= -90 && la <= 90 && lo >= -180 && lo <= 180 && !(la == 0 && lo == 0) {
			return "", la, lo, true
		}
	}
	return strings.TrimSpace(q), 0, 0, false
}
