// mountains finds the Swiss mountains whose height in metres is a valid
// siteswap. It reads the sortable table of the German Wikipedia's "Liste
// von Bergen in der Schweiz", keeps the peaks whose height is a valid
// vanilla siteswap, looks up their coordinates (from their articles) and
// downloads a small thumbnail of their picture from Wikimedia Commons into
// apps/web/public/mountains/, with the author and licence to credit it.
//
//	go run ./cmd/mountains
//
// writes apps/web/public/data/mountain-siteswaps.json, which the Mountain
// Siteswaps page and the built-in siteswap trivia (cmd/gentrivia) read.
package main

import (
	"cmp"
	"encoding/json"
	"flag"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// Wikimedia asks API clients to identify themselves; this is the format
// cmd/fetchcoats uses too.
const userAgent = "Mozilla/5.0 (compatible; go-juggle-fetcher/1.0; +https://github.com/gottschali/go-juggle)"

const (
	wikiAPI   = "https://de.wikipedia.org/w/api.php?"
	geoAPI    = "https://api3.geo.admin.ch/rest/services/api/SearchServer?"
	wikiPage  = "Liste von Bergen in der Schweiz"
	wikiBase  = "https://de.wikipedia.org/wiki/"
	thumbSize = 160 // px, the thumbnail's width
)

// mountain is one entry of the JSON dataset the frontend reads.
type mountain struct {
	Name string `json:"name"`
	// Height is the summit's height in metres, which is the siteswap.
	Height string `json:"height"`
	// Siteswap is the normalized (canonical rotation) form of the pattern.
	Siteswap string `json:"siteswap"`
	Balls    int    `json:"balls"`
	// Region and Massif are as the list gives them, e.g. "Wallis" and
	// "Mischabel-Gruppe"; either may be empty.
	Region string `json:"region"`
	Massif string `json:"massif"`
	// Article is the mountain's Wikipedia article (the list's link), if any.
	Article *string  `json:"article"`
	Lat     *float64 `json:"lat"`
	Lon     *float64 `json:"lon"`
	// Image is the thumbnail's path under apps/web/public, if there is one.
	Image *string `json:"image"`
	// ImagePage is the picture's page on Commons, with the full image.
	ImagePage    *string `json:"imagePage"`
	ImageArtist  *string `json:"imageArtist"`
	ImageLicense *string `json:"imageLicense"`
}

type dataset struct {
	GeneratedAt string     `json:"generatedAt"`
	Source      string     `json:"source"`
	Entries     []mountain `json:"entries"`
}

// row is one parsed row of the list's table.
type row struct {
	name, height, region, massif string
	article, imageFile           string
}

type client struct {
	http  *http.Client
	delay time.Duration
}

func (c *client) get(rawURL string) ([]byte, error) {
	req, err := http.NewRequest(http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", userAgent)
	var lastErr error
	for attempt := range 3 {
		if attempt > 0 {
			time.Sleep(c.delay * time.Duration(1<<attempt))
		}
		resp, err := c.http.Do(req)
		if err != nil {
			lastErr = err
			continue
		}
		data, err := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if err != nil {
			lastErr = err
			continue
		}
		if resp.StatusCode == http.StatusOK {
			time.Sleep(c.delay)
			return data, nil
		}
		lastErr = fmt.Errorf("%s: %s", rawURL, resp.Status)
		if resp.StatusCode < 500 && resp.StatusCode != http.StatusTooManyRequests {
			break
		}
	}
	return nil, lastErr
}

func (c *client) api(action, prop string, params url.Values, into any) error {
	params.Set("prop", prop)
	params.Set("action", action)
	params.Set("format", "json")
	params.Set("formatversion", "2")
	data, err := c.get(wikiAPI + params.Encode())
	if err != nil {
		return err
	}
	return json.Unmarshal(data, into)
}

func (c *client) wikitext(page string) (string, error) {
	var payload struct {
		Parse struct {
			Wikitext string `json:"wikitext"`
		} `json:"parse"`
	}
	err := c.api("parse", "wikitext", url.Values{"page": {page}}, &payload)
	return payload.Parse.Wikitext, err
}

type coordinates struct{ Lat, Lon float64 }

// coordinates looks up the primary coordinates of articles, following
// redirects, keyed by the title asked for.
func (c *client) coordinates(titles []string) (map[string]coordinates, error) {
	var payload struct {
		Query struct {
			Normalized []struct{ From, To string } `json:"normalized"`
			Redirects  []struct{ From, To string } `json:"redirects"`
			Pages      []struct {
				Title       string `json:"title"`
				Coordinates []struct {
					Lat float64 `json:"lat"`
					Lon float64 `json:"lon"`
				} `json:"coordinates"`
			} `json:"pages"`
		} `json:"query"`
	}
	err := c.api("query", "coordinates", url.Values{
		"redirects": {"1"},
		"titles":    {strings.Join(titles, "|")},
	}, &payload)
	if err != nil {
		return nil, err
	}
	byTitle := map[string]coordinates{}
	for _, p := range payload.Query.Pages {
		if len(p.Coordinates) > 0 {
			byTitle[p.Title] = coordinates{p.Coordinates[0].Lat, p.Coordinates[0].Lon}
		}
	}
	result := map[string]coordinates{}
	for _, t := range titles {
		resolved := t
		for _, n := range payload.Query.Normalized {
			if n.From == resolved {
				resolved = n.To
			}
		}
		for _, r := range payload.Query.Redirects {
			if r.From == resolved {
				resolved = r.To
			}
		}
		if co, ok := byTitle[resolved]; ok {
			result[t] = co
		}
	}
	return result, nil
}

// peak is a summit in swisstopo's gazetteer.
type peak struct {
	coordinates
	municipality string
}

var gazetteerLabelRe = regexp.MustCompile(`<b>(.*?)</b>.*? - (.*)$`)

// peaks searches geo.admin.ch's gazetteer for summits named exactly name.
func (c *client) peaks(name string) ([]peak, error) {
	data, err := c.get(geoAPI + url.Values{
		"searchText": {name}, "type": {"locations"}, "origins": {"gazetteer"}, "limit": {"10"},
	}.Encode())
	if err != nil {
		return nil, err
	}
	var payload struct {
		Results []struct {
			Attrs struct {
				Label       string  `json:"label"`
				ObjectClass string  `json:"objectclass"`
				Lat         float64 `json:"lat"`
				Lon         float64 `json:"lon"`
			} `json:"attrs"`
		} `json:"results"`
	}
	if err := json.Unmarshal(data, &payload); err != nil {
		return nil, err
	}
	var found []peak
	for _, r := range payload.Results {
		m := gazetteerLabelRe.FindStringSubmatch(r.Attrs.Label)
		// TLM_NAME_PKT are named points: summits, passes, ...; the label
		// says which ("Gipfel", "Hauptgipfel", "Alpiner Gipfel").
		if r.Attrs.ObjectClass != "TLM_NAME_PKT" || m == nil || !strings.Contains(r.Attrs.Label, "ipfel</i>") ||
			sameName(m[1]) != sameName(name) {
			continue
		}
		found = append(found, peak{coordinates{r.Attrs.Lat, r.Attrs.Lon}, m[2]})
	}
	return found, nil
}

// sameName folds the spellings the list and the gazetteer differ in
// ("Rigi-Kulm", "Rigi Kulm").
func sameName(s string) string {
	return strings.Join(strings.Fields(strings.ReplaceAll(strings.ToLower(s), "-", " ")), " ")
}

// municipalityHints picks between summits of the same name where the
// list's article has no coordinates to pick the nearest by.
var municipalityHints = map[string]string{
	"Hüser":      "Sennwald",  // Alpstein, not the one in Obwalden
	"Rinderhorn": "Leukerbad", // 3449 m, at the Gemmi
}

// locate prefers the gazetteer's summit, which is exact, over the
// article's coordinates, which for a peak linked to its range (Brisi to
// Churfirsten) are the range's.
func (c *client) locate(name string, article *coordinates) (*coordinates, error) {
	found, err := c.peaks(name)
	if err != nil {
		return nil, err
	}
	if hint, ok := municipalityHints[name]; ok {
		found = slices.DeleteFunc(found, func(p peak) bool { return !strings.Contains(p.municipality, hint) })
	}
	switch {
	case len(found) == 1:
		return &found[0].coordinates, nil
	case len(found) > 1 && article != nil:
		nearest := slices.MinFunc(found, func(a, b peak) int {
			return cmp.Compare(distance2(a.coordinates, *article), distance2(b.coordinates, *article))
		})
		return &nearest.coordinates, nil
	case len(found) > 1:
		return nil, fmt.Errorf("%d summits named %q, add a municipality hint", len(found), name)
	}
	return article, nil
}

func distance2(a, b coordinates) float64 {
	return (a.Lat-b.Lat)*(a.Lat-b.Lat) + (a.Lon-b.Lon)*(a.Lon-b.Lon)
}

type imageInfo struct {
	ThumbURL       string `json:"thumburl"`
	DescriptionURL string `json:"descriptionurl"`
	ExtMetadata    map[string]struct {
		Value string `json:"value"`
	} `json:"extmetadata"`
}

// imageInfo looks up a thumbnail URL and the credit of a file.
func (c *client) imageInfo(file string) (imageInfo, error) {
	var payload struct {
		Query struct {
			Pages []struct {
				ImageInfo []imageInfo `json:"imageinfo"`
			} `json:"pages"`
		} `json:"query"`
	}
	err := c.api("query", "imageinfo", url.Values{
		"titles": {"Datei:" + file},
		"iiprop": {"url|extmetadata"}, "iiurlwidth": {fmt.Sprint(thumbSize)},
		"iiextmetadatafilter": {"Artist|LicenseShortName"},
	}, &payload)
	if err != nil {
		return imageInfo{}, err
	}
	if len(payload.Query.Pages) == 0 || len(payload.Query.Pages[0].ImageInfo) == 0 {
		return imageInfo{}, fmt.Errorf("no image info for %q", file)
	}
	return payload.Query.Pages[0].ImageInfo[0], nil
}

var (
	linkRe     = regexp.MustCompile(`\[\[([^\]|]+)(?:\|([^\]]*))?\]\]`)
	fileRe     = regexp.MustCompile(`\[\[(?:Datei|File|Bild):([^\]|]+)`)
	templateRe = regexp.MustCompile(`\{\{[^}]*\}\}`)
	tagRe      = regexp.MustCompile(`<[^>]*>`)
	refRe      = regexp.MustCompile(`(?s)<ref[^>]*/>|<ref[^>]*>.*?</ref>`)
	heightRe   = regexp.MustCompile(`^(\d{3,4})\s*m\b`)
	slugRe     = regexp.MustCompile(`[^a-z0-9]+`)
)

// plain renders a cell's wikitext as text: links become their labels,
// templates, references and tags go.
func plain(s string) string {
	s = refRe.ReplaceAllString(s, "")
	s = linkRe.ReplaceAllStringFunc(s, func(m string) string {
		parts := linkRe.FindStringSubmatch(m)
		if parts[2] != "" {
			return parts[2]
		}
		return parts[1]
	})
	s = templateRe.ReplaceAllString(s, "")
	s = tagRe.ReplaceAllString(s, " ")
	return strings.Join(strings.Fields(html.UnescapeString(s)), " ")
}

// cellValue drops a cell's attributes (`align="center" | value`).
func cellValue(cell string) string {
	depth := 0
	for i := 0; i < len(cell); i++ {
		switch {
		case strings.HasPrefix(cell[i:], "[["), strings.HasPrefix(cell[i:], "{{"):
			depth++
			i++
		case strings.HasPrefix(cell[i:], "]]"), strings.HasPrefix(cell[i:], "}}"):
			depth--
			i++
		case cell[i] == '|' && depth == 0:
			return strings.TrimSpace(cell[i+1:])
		}
	}
	return strings.TrimSpace(cell)
}

// splitCells splits a table row's wikitext into its cells: each starts on
// a line beginning with "|", and "||" separates cells on one line. Lines
// that don't start with "|" continue the previous cell.
func splitCells(rowText string) []string {
	var cells []string
	for _, line := range strings.Split(rowText, "\n") {
		if !strings.HasPrefix(line, "|") {
			if len(cells) > 0 {
				cells[len(cells)-1] += "\n" + line
			}
			continue
		}
		cells = append(cells, strings.Split(line[1:], "||")...)
	}
	for i, c := range cells {
		cells[i] = cellValue(c)
	}
	return cells
}

// parseList parses the "Sortierbare Liste" table: picture, summit, height,
// type, region, massif, dominance, prominence.
func parseList(wikitext string) ([]row, error) {
	start := strings.Index(wikitext, "== Sortierbare Liste ==")
	if start < 0 {
		return nil, fmt.Errorf("no sortable list section")
	}
	section := wikitext[start:]
	tableStart := strings.Index(section, "{|")
	tableEnd := strings.Index(section, "\n|}")
	if tableStart < 0 || tableEnd < tableStart {
		return nil, fmt.Errorf("no table in the sortable list section")
	}
	var rows []row
	for _, chunk := range strings.Split(section[tableStart:tableEnd], "\n|-")[1:] {
		// The chunk's first line is the rest of the "|-" line (row styles).
		_, body, _ := strings.Cut(chunk, "\n")
		cells := splitCells(body)
		if len(cells) < 6 {
			continue // the header row, which uses "!"
		}
		m := heightRe.FindStringSubmatch(plain(cells[2]))
		if m == nil {
			fmt.Fprintf(os.Stderr, "WARN no height in %q\n", cells[2])
			continue
		}
		r := row{
			name:   plain(cells[1]),
			height: m[1],
			region: plain(cells[4]),
			massif: plain(cells[5]),
		}
		if link := linkRe.FindStringSubmatch(cells[1]); link != nil {
			r.article = strings.TrimSpace(link[1])
		}
		if file := fileRe.FindStringSubmatch(cells[0]); file != nil {
			r.imageFile = strings.TrimSpace(file[1])
		}
		rows = append(rows, r)
	}
	return rows, nil
}

func slug(name string) string {
	s := strings.NewReplacer("ä", "ae", "ö", "oe", "ü", "ue", "é", "e", "è", "e", "à", "a").Replace(strings.ToLower(name))
	return strings.Trim(slugRe.ReplaceAllString(s, "-"), "-")
}

func check(err error) {
	if err != nil {
		panic(err)
	}
}

func ptr[T any](v T) *T { return &v }

func main() {
	out := flag.String("out", "./apps/web/public/data/mountain-siteswaps.json", "JSON output path")
	imageDir := flag.String("images", "./apps/web/public/mountains", "thumbnail directory (served as mountains/)")
	delay := flag.Duration("delay", 300*time.Millisecond, "delay between Wikimedia requests")
	flag.Parse()

	c := &client{http: &http.Client{Timeout: 30 * time.Second}, delay: *delay}
	wikitext, err := c.wikitext(wikiPage)
	check(err)
	rows, err := parseList(wikitext)
	check(err)
	fmt.Println("Parsed", len(rows), "mountains from", wikiPage)

	var entries []mountain
	var sources []row // the row each entry comes from
	var articles []string
	for _, r := range rows {
		s, err := siteswap.NewVanilla(r.height)
		if err != nil {
			continue // not a siteswap
		}
		e := mountain{
			Name: r.name, Height: r.height, Siteswap: s.Normalize().String(), Balls: s.Props(),
			Region: r.region, Massif: r.massif,
		}
		if r.article != "" {
			e.Article = ptr(wikiBase + url.PathEscape(strings.ReplaceAll(r.article, " ", "_")))
			articles = append(articles, r.article)
		}
		entries = append(entries, e)
		sources = append(sources, r)
	}
	fmt.Println(len(entries), "of them are valid siteswaps")

	coords := map[string]coordinates{}
	for chunk := range slices.Chunk(articles, 50) {
		found, err := c.coordinates(chunk)
		check(err)
		for k, v := range found {
			coords[k] = v
		}
	}

	check(os.MkdirAll(*imageDir, 0o755))
	for i := range entries {
		e := &entries[i]
		r := sources[i]
		var article *coordinates
		if co, ok := coords[r.article]; ok {
			article = &co
		}
		co, err := c.locate(e.Name, article)
		switch {
		case err != nil:
			fmt.Fprintf(os.Stderr, "WARN %s: %v\n", e.Name, err)
		case co == nil:
			fmt.Fprintf(os.Stderr, "WARN %s: no coordinates\n", e.Name)
		default:
			e.Lat, e.Lon = ptr(co.Lat), ptr(co.Lon)
		}
		if r.imageFile == "" {
			continue
		}
		info, err := c.imageInfo(r.imageFile)
		if err != nil {
			fmt.Fprintf(os.Stderr, "WARN %s: %v\n", e.Name, err)
			continue
		}
		thumb, err := c.get(info.ThumbURL)
		if err != nil {
			fmt.Fprintf(os.Stderr, "WARN %s: thumbnail: %v\n", e.Name, err)
			continue
		}
		thumbURL, err := url.Parse(info.ThumbURL)
		check(err)
		ext := strings.ToLower(path.Ext(thumbURL.Path))
		if ext == ".jpeg" {
			ext = ".jpg"
		}
		name := slug(e.Name) + ext
		check(os.WriteFile(filepath.Join(*imageDir, name), thumb, 0o644))
		e.Image = ptr("mountains/" + name)
		e.ImagePage = ptr(info.DescriptionURL)
		// Some old uploads say "selber" ("self") before naming the uploader.
		if a := strings.TrimPrefix(plain(info.ExtMetadata["Artist"].Value), "selber. "); a != "" {
			e.ImageArtist = &a
		}
		if l := info.ExtMetadata["LicenseShortName"].Value; l != "" {
			e.ImageLicense = &l
		}
	}

	// Highest first, compared as numbers: "912" is lower than "1115".
	slices.SortFunc(entries, func(a, b mountain) int {
		return cmp.Or(cmp.Compare(len(b.Height), len(a.Height)), strings.Compare(b.Height, a.Height))
	})
	data, err := json.MarshalIndent(dataset{
		GeneratedAt: time.Now().UTC().Format(time.RFC3339),
		Source:      wikiBase + url.PathEscape(strings.ReplaceAll(wikiPage, " ", "_")),
		Entries:     entries,
	}, "", " ")
	check(err)
	check(os.MkdirAll(filepath.Dir(*out), 0o755))
	check(os.WriteFile(*out, append(data, '\n'), 0o644))
	fmt.Printf("Wrote %d mountains to %s\n", len(entries), *out)
}
