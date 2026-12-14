package recordsync

import (
	"html"
	"regexp"
	"strconv"
	"strings"
)

// ListEntry is one line of the pattern list: `3 ball (4x,2x)(4,2x)*`.
type ListEntry struct {
	ID   int
	Name string // the line without its link, e.g. "3 ball (4x,2x) shower"
}

var listRe = regexp.MustCompile(`goToPattern\((\d+)\)">([^<]*)</a>`)

// ParseList reads the pattern list the search endpoint returns.
func ParseList(page []byte) []ListEntry {
	var out []ListEntry
	for _, m := range listRe.FindAllSubmatch(page, -1) {
		id, _ := strconv.Atoi(string(m[1]))
		out = append(out, ListEntry{ID: id, Name: html.UnescapeString(string(m[2]))})
	}
	return out
}

// Record is one row of a pattern's table.
type Record struct {
	Rank      int      `json:"rank"`
	Juggler   string   `json:"juggler"`
	JugglerID string   `json:"juggler_id"`
	Country   string   `json:"country,omitempty"`
	Result    string   `json:"result"`            // as shown: "17m 56s" or "51c"
	Seconds   int      `json:"seconds,omitempty"` // duration records
	Catches   int      `json:"catches,omitempty"` // catch-count records
	Tags      []string `json:"tags,omitempty"`    // structured modifiers, e.g. "leading with right hand"
	Date      string   `json:"date,omitempty"`    // YYYY-MM-DD
	Video     string   `json:"video,omitempty"`
	RecordID  string   `json:"record_id,omitempty"`
}

// Page is what a pattern page tells.
type Page struct {
	Title      string
	Siteswap   string // the one the page animates; some pages have none
	Jugglers   int
	Records    int
	Difficulty float64
	Ratings    int
	AddedOn    string
	Rows       []Record
	JugglerIDs []string // every juggler on the table, for exact unions
}

var (
	titleRe    = regexp.MustCompile(`<h2>Records for ([^<]*)</h2>`)
	jugglersRe = regexp.MustCompile(`Number of jugglers:\s*(\d+)`)
	recordsRe  = regexp.MustCompile(`Number of records:\s*(\d+)`)
	diffRe     = regexp.MustCompile(`id="difficulty-mean">([\d.]+)</span>/10 - from <span id="difficulty-number-of-ratings">(\d+)`)
	addedRe    = regexp.MustCompile(`Added on (\d{4}-\d\d-\d\d)`)
	rowStartRe = regexp.MustCompile(`<tr ><td[^>]*>=?(\d+)</td>`) // "=5" is a tie
	countryRe  = regexp.MustCompile(`flag-icon-([a-z]{2,3})"`)
	jugglerRe  = regexp.MustCompile(`<a href="juggler_page\?j=([^"]+)">([^<]*)</a>`)
	animRe     = regexp.MustCompile(`new SiteswapJS\("animator-canvas",\s*"([^"]*)"`)
	cellRe     = regexp.MustCompile(`(?s)<td[^>]*>(.*?)</td>`)
	tagRe      = regexp.MustCompile(`tag-icon" value="([^"]*)"`)
	videoRe    = regexp.MustCompile(`<a href="(https?://[^"]+)"[^>]*><span[^>]*>videocam`)
	recIDRe    = regexp.MustCompile(`view_record\?r=(\d+)`)
	dateRe     = regexp.MustCompile(`^\d{4}-\d\d-\d\d$`)
	durRe      = regexp.MustCompile(`(?:(\d+)d)?\s*(?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:(\d+)s)?`)
	tagStrip   = regexp.MustCompile(`(?s)<div class="tag-icon".*?</div>\s*</div>`)
)

// ParsePage reads a pattern page.
func ParsePage(page []byte) Page {
	s := string(page)
	var p Page
	if m := titleRe.FindStringSubmatch(s); m != nil {
		p.Title = html.UnescapeString(m[1])
	}
	if m := animRe.FindStringSubmatch(s); m != nil {
		p.Siteswap = html.UnescapeString(m[1])
	}
	if m := jugglersRe.FindStringSubmatch(s); m != nil {
		p.Jugglers, _ = strconv.Atoi(m[1])
	}
	if m := recordsRe.FindStringSubmatch(s); m != nil {
		p.Records, _ = strconv.Atoi(m[1])
	}
	if m := diffRe.FindStringSubmatch(s); m != nil {
		p.Difficulty, _ = strconv.ParseFloat(m[1], 64)
		p.Ratings, _ = strconv.Atoi(m[2])
	}
	if m := addedRe.FindStringSubmatch(s); m != nil {
		p.AddedOn = m[1]
	}
	// Split the table at each row start.
	idx := rowStartRe.FindAllStringIndex(s, -1)
	seen := map[string]bool{}
	for i, loc := range idx {
		end := len(s)
		if i+1 < len(idx) {
			end = idx[i+1][0]
		} else if j := strings.Index(s[loc[0]:], "</table>"); j >= 0 {
			end = loc[0] + j
		}
		row := s[loc[0]:end]
		r := parseRow(row)
		if r.JugglerID == "" {
			continue
		}
		p.Rows = append(p.Rows, r)
		if !seen[r.JugglerID] {
			seen[r.JugglerID] = true
			p.JugglerIDs = append(p.JugglerIDs, r.JugglerID)
		}
	}
	return p
}

func parseRow(row string) Record {
	var r Record
	cells := cellRe.FindAllStringSubmatch(row, -1)
	if len(cells) < 5 {
		return r
	}
	r.Rank, _ = strconv.Atoi(strings.TrimPrefix(strings.TrimSpace(cells[0][1]), "="))
	if m := countryRe.FindStringSubmatch(cells[1][1]); m != nil {
		r.Country = m[1]
	}
	if m := jugglerRe.FindStringSubmatch(cells[2][1]); m != nil {
		r.JugglerID, r.Juggler = m[1], html.UnescapeString(m[2])
	}
	for _, m := range tagRe.FindAllStringSubmatch(cells[3][1], -1) {
		r.Tags = append(r.Tags, m[1])
	}
	r.Result = strings.TrimSpace(strings.Join(strings.Fields(stripTags(tagStrip.ReplaceAllString(cells[3][1], ""))), " "))
	r.Seconds, r.Catches = parseResult(r.Result)
	if d := strings.TrimSpace(cells[4][1]); dateRe.MatchString(d) {
		r.Date = d
	}
	if m := videoRe.FindStringSubmatch(row); m != nil {
		r.Video = html.UnescapeString(m[1])
	}
	if m := recIDRe.FindStringSubmatch(row); m != nil {
		r.RecordID = m[1]
	}
	return r
}

func stripTags(s string) string {
	return regexp.MustCompile(`<[^>]*>`).ReplaceAllString(s, "")
}

// parseResult turns "17m 56s" into seconds, "51c" into catches and
// "13m 53s (1500c)" into both.
func parseResult(s string) (seconds, catches int) {
	s = strings.TrimSpace(s)
	if m := catchesRe.FindStringSubmatch(s); m != nil {
		catches, _ = strconv.Atoi(m[1])
		s = strings.TrimSpace(strings.Replace(s, m[0], "", 1))
	}
	if m := durRe.FindStringSubmatch(s); m != nil && m[0] != "" {
		at := func(i int) int { v, _ := strconv.Atoi(m[i]); return v }
		seconds = at(1)*86400 + at(2)*3600 + at(3)*60 + at(4)
	}
	return seconds, catches
}

var catchesRe = regexp.MustCompile(`\(?(\d+)c\)?`)
