package edgesync

import (
	"encoding/json"
	"encoding/xml"
	"fmt"
	"html"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var (
	eventRowSplit = regexp.MustCompile(`<tr id="EventRow(\d+)">`)
	rowCells      = regexp.MustCompile(`(?s)<a\s+href="/event\.php\?EventID=\d+">(.*?)</a></td><td class="Date">(\d{4}-\d{2}-\d{2})</td><td class="Number">(\d+)</td><td><a href="/events\.php\?Region=([A-Za-z_]+)`)
	ldJSON        = regexp.MustCompile(`(?s)<script type="application/ld\+json">(.*?)</script>`)
	h1            = regexp.MustCompile(`(?s)<h1>(.*?)</h1>`)
	whenBlock     = regexp.MustCompile(`(?s)<h2>When:</h2><p>(.*?)</p>`)
	whereLink     = regexp.MustCompile(`(?s)<h2>Where:</h2><p>(?:<a href="([^"]*)">)?(?:<addr>)?(.*?)(?:</addr>)?(?:</a>)?</p>`)
	regionLink    = regexp.MustCompile(`/events\.php\?Region=([a-z]{2})[&"]`)
	tags          = regexp.MustCompile(`<[^>]*>`)
	dateInText    = regexp.MustCompile(`\d{1,2} [A-Z][a-z]+ \d{4}`)
	isoDate       = regexp.MustCompile(`\d{4}-\d{2}-\d{2}`)
)

func text(s string) string {
	return strings.TrimSpace(html.UnescapeString(tags.ReplaceAllString(s, "")))
}

func parseISO(s string) *time.Time {
	t, err := time.Parse("2006-01-02", s)
	if err != nil {
		return nil
	}
	return &t
}

// ParseEventsList reads an events.php page: one row per event with its
// start date, length, country and, from the embedded JSON-LD, the address.
// The page has no coordinates.
func ParseEventsList(page string) []Event {
	idx := eventRowSplit.FindAllStringSubmatchIndex(page, -1)
	var events []Event
	for i, m := range idx {
		end := len(page)
		if i+1 < len(idx) {
			end = idx[i+1][0]
		}
		row := page[m[1]:end]
		id, _ := strconv.Atoi(page[m[2]:m[3]])
		cells := rowCells.FindStringSubmatch(row)
		if cells == nil {
			continue
		}
		e := Event{ID: id, Title: text(cells[1]), GeoSource: GeoNone}
		e.Start = parseISO(cells[2])
		if days, _ := strconv.Atoi(cells[3]); e.Start != nil && days > 0 {
			end := e.Start.AddDate(0, 0, days-1)
			e.End = &end
		}
		if r := strings.ToLower(cells[4]); len(r) == 2 {
			e.Country = r
		}
		if ld := ldJSON.FindStringSubmatch(row); ld != nil {
			var v struct {
				Location struct {
					Address string `json:"address"`
				} `json:"location"`
			}
			if json.Unmarshal([]byte(ld[1]), &v) == nil {
				e.Address = strings.TrimSpace(v.Location.Address)
			}
		}
		e.SeriesKey = SeriesKey(e.Title)
		events = append(events, e)
	}
	return events
}

// ParseEventPage reads one event.php page. It reads the title, dates, the
// Where link and the country link, and nothing below them: the attendee
// list names users and is ignored.
func ParseEventPage(id int, page string) (Event, error) {
	t := h1.FindStringSubmatch(page)
	if t == nil {
		return Event{}, fmt.Errorf("event %d: no title", id)
	}
	e := Event{ID: id, Title: text(t[1]), GeoSource: GeoNone}
	if w := whenBlock.FindStringSubmatch(page); w != nil {
		var days []time.Time
		for _, d := range dateInText.FindAllString(text(w[1]), 2) {
			if t, err := time.Parse("2 January 2006", d); err == nil {
				days = append(days, t)
			}
		}
		if len(days) > 0 {
			e.Start = &days[0]
			e.End = &days[len(days)-1]
		}
	}
	if w := whereLink.FindStringSubmatch(page); w != nil {
		e.Address = text(w[2])
		if w[1] != "" {
			addr, lat, lng, ok := ParseMapLink(html.UnescapeString(w[1]))
			if ok {
				e.Lat, e.Lng, e.GeoSource = &lat, &lng, GeoEdge
			} else if addr != "" {
				e.Address = addr
			}
		}
	}
	if r := regionLink.FindStringSubmatch(page); r != nil {
		e.Country = r[1]
	}
	e.SeriesKey = SeriesKey(e.Title)
	return e, nil
}

type rss struct {
	Items []struct {
		Title       string `xml:"title"`
		Description string `xml:"description"`
		Link        string `xml:"link"`
	} `xml:"channel>item"`
}

var (
	feedID   = regexp.MustCompile(`EventID=(\d+)`)
	feedHref = regexp.MustCompile(`href="([^"]*maps\.google\.[^"]*)"[^>]*>(.*?)</a>`)
	feedWhen = regexp.MustCompile(`(?s)<b>When:</b>(.*?)</p>`)
)

// ParseFeed reads Edge's latest-events RSS feed. Each item's description
// carries the Where link (with coordinates when Edge has them) and the
// When text.
func ParseFeed(data []byte) ([]Event, error) {
	var f rss
	if err := xml.Unmarshal(data, &f); err != nil {
		return nil, err
	}
	var events []Event
	for _, it := range f.Items {
		m := feedID.FindStringSubmatch(it.Link)
		if m == nil {
			continue
		}
		id, _ := strconv.Atoi(m[1])
		e := Event{ID: id, Title: strings.TrimSpace(it.Title), GeoSource: GeoNone}
		if w := feedHref.FindStringSubmatch(it.Description); w != nil {
			e.Address = text(w[2])
			addr, lat, lng, ok := ParseMapLink(html.UnescapeString(w[1]))
			if ok {
				e.Lat, e.Lng, e.GeoSource = &lat, &lng, GeoEdge
			} else if addr != "" {
				e.Address = addr
			}
		}
		if w := feedWhen.FindStringSubmatch(it.Description); w != nil {
			dates := isoDate.FindAllString(text(w[1]), 2)
			if len(dates) > 0 {
				e.Start = parseISO(dates[0])
				e.End = parseISO(dates[len(dates)-1])
			}
		}
		e.SeriesKey = SeriesKey(e.Title)
		events = append(events, e)
	}
	return events, nil
}
