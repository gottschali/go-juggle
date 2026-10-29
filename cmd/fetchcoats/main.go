// fetchcoats resolves the towns of the PLZ-siteswap dataset to Wikidata
// items, downloads their coat-of-arms images (property P94) from Wikimedia
// Commons into apps/web/public/flags/towns/<plz>.png, and writes an HTML
// report to review the matches. Best effort: towns without a confident
// match or without a coat of arms are simply skipped.
package main

import (
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"html"
	"image"
	_ "image/jpeg" // some Commons thumbnails are JPEGs
	"image/png"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"
	"unicode"

	"golang.org/x/image/draw"
	"golang.org/x/text/unicode/norm"
)

// Wikimedia rejects plain tool UAs from some networks; the standard
// self-identifying crawler format passes and still satisfies their policy.
const userAgent = "Mozilla/5.0 (compatible; go-juggle-fetcher/1.0; +https://github.com/gottschali/go-juggle)"

const wikidataAPI = "https://www.wikidata.org/w/api.php?"

// wikidataQuery params shared by every Wikidata API call.
func wikidataQuery(action string) url.Values {
	return url.Values{
		"action": {action},
		"format": {"json"},
	}
}

type plzEntry struct {
	Plz    string `json:"plz"`
	Town   string `json:"town"`
	Canton string `json:"canton"`
}

type plzDataset struct {
	Entries []plzEntry `json:"entries"`
}

// resolution is the cached outcome of matching one town on Wikidata.
type resolution struct {
	QID         string `json:"qid"`
	Label       string `json:"label"`
	Description string `json:"description"`
	CoatFile    string `json:"coatFile"`
	Note        string `json:"note"`
}

type fetcher struct {
	client  *http.Client
	delay   time.Duration
	cache   map[string]resolution
	dirty   bool
	verbose bool
}

func (f *fetcher) get(rawURL string) ([]byte, error) {
	req, err := http.NewRequest(http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", userAgent)
	var lastErr error
	for attempt := range 3 {
		if attempt > 0 {
			time.Sleep(f.delay * time.Duration(1<<attempt))
		}
		resp, err := f.client.Do(req)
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
			time.Sleep(f.delay)
			return data, nil
		}
		lastErr = fmt.Errorf("%s: %s", rawURL, resp.Status)
		if resp.StatusCode < 500 {
			break
		}
	}
	return nil, lastErr
}

type searchCandidate struct {
	ID          string `json:"id"`
	Label       string `json:"label"`
	Description string `json:"description"`
}

func (f *fetcher) searchEntities(town, language string) ([]searchCandidate, error) {
	q := wikidataQuery("wbsearchentities")
	q.Set("search", town)
	q.Set("language", language)
	q.Set("uselang", language)
	q.Set("type", "item")
	q.Set("limit", "7")
	data, err := f.get(wikidataAPI + q.Encode())
	if err != nil {
		return nil, err
	}
	var payload struct {
		Search []searchCandidate `json:"search"`
	}
	if err := json.Unmarshal(data, &payload); err != nil {
		return nil, err
	}
	return payload.Search, nil
}

func normalizeName(s string) string {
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

var placeWords = []string{
	"gemeinde", "municipality", "commune", "comune", "vischnanca",
	"ortschaft", "dorf", "village", "locality", "stadt", "city", "town",
}

var swissWords = []string{"schweiz", "switzerland", "suisse", "svizzera", "kanton", "canton"}

// scoreCandidate rates how plausibly a Wikidata search hit is the Swiss
// place we are looking for. Candidates scoring 0 are rejected.
func scoreCandidate(c searchCandidate, town string) int {
	desc := normalizeName(c.Description)
	score := 0
	for _, w := range placeWords {
		if strings.Contains(desc, w) {
			score += 2
			break
		}
	}
	for _, w := range swissWords {
		if strings.Contains(desc, w) {
			score++
			break
		}
	}
	if score == 0 {
		return 0
	}
	if normalizeName(c.Label) == normalizeName(town) {
		score += 2
	}
	return score
}

func (f *fetcher) coatClaim(qid string) (string, error) {
	q := wikidataQuery("wbgetclaims")
	q.Set("entity", qid)
	q.Set("property", "P94")
	data, err := f.get(wikidataAPI + q.Encode())
	if err != nil {
		return "", err
	}
	var payload struct {
		Claims struct {
			P94 []struct {
				Mainsnak struct {
					Datavalue struct {
						Value string `json:"value"`
					} `json:"datavalue"`
				} `json:"mainsnak"`
			} `json:"P94"`
		} `json:"claims"`
	}
	if err := json.Unmarshal(data, &payload); err != nil {
		return "", err
	}
	if len(payload.Claims.P94) == 0 {
		return "", nil
	}
	return payload.Claims.P94[0].Mainsnak.Datavalue.Value, nil
}

// parentEntity returns the QID of the administrative unit the item lies in
// (P131), so localities can inherit their municipality's arms.
func (f *fetcher) parentEntity(qid string) (string, error) {
	q := wikidataQuery("wbgetclaims")
	q.Set("entity", qid)
	q.Set("property", "P131")
	data, err := f.get(wikidataAPI + q.Encode())
	if err != nil {
		return "", err
	}
	var payload struct {
		Claims struct {
			P131 []struct {
				Mainsnak struct {
					Datavalue struct {
						Value struct {
							ID string `json:"id"`
						} `json:"value"`
					} `json:"datavalue"`
				} `json:"mainsnak"`
			} `json:"P131"`
		} `json:"claims"`
	}
	if err := json.Unmarshal(data, &payload); err != nil {
		return "", err
	}
	if len(payload.Claims.P131) == 0 {
		return "", nil
	}
	return payload.Claims.P131[0].Mainsnak.Datavalue.Value.ID, nil
}

// resolve finds the Wikidata item and coat-of-arms file for a town,
// using the cache when possible. An override QID skips the search.
func (f *fetcher) resolve(town, canton, overrideQID string) resolution {
	key := town + "|" + canton
	if overrideQID != "" {
		key += "|" + overrideQID
	}
	if res, ok := f.cache[key]; ok {
		return res
	}

	res := resolution{}
	if overrideQID != "" {
		res.QID = overrideQID
		res.Label = town
		res.Note = "override"
	} else {
		best := searchCandidate{}
		bestScore := 0
		for _, lang := range []string{"de", "fr"} {
			candidates, err := f.searchEntities(town, lang)
			if err != nil {
				res.Note = fmt.Sprintf("search failed: %v", err)
				f.cache[key] = res
				f.dirty = true
				return res
			}
			for _, c := range candidates {
				if s := scoreCandidate(c, town); s > bestScore {
					best, bestScore = c, s
				}
			}
			if bestScore >= 4 {
				break
			}
		}
		if bestScore == 0 {
			res.Note = "no plausible Wikidata match"
			f.cache[key] = res
			f.dirty = true
			return res
		}
		res.QID = best.ID
		res.Label = best.Label
		res.Description = best.Description
		if bestScore < 4 {
			res.Note = "low confidence"
		}
	}

	coat, err := f.coatClaim(res.QID)
	if err == nil && coat == "" {
		// localities rarely carry arms themselves; climb to the
		// municipality they belong to
		current := res.QID
		for hop := 0; hop < 2 && coat == ""; hop++ {
			parent, perr := f.parentEntity(current)
			if perr != nil || parent == "" {
				break
			}
			coat, err = f.coatClaim(parent)
			if err != nil {
				break
			}
			if coat != "" {
				res.Note = strings.TrimSpace(res.Note + "; arms via parent " + parent)
			}
			current = parent
		}
	}
	switch {
	case err != nil:
		res.Note = fmt.Sprintf("claims lookup failed: %v", err)
	case coat == "":
		res.Note = strings.TrimSpace(res.Note + "; no coat of arms (P94)")
	default:
		res.CoatFile = coat
	}
	f.cache[key] = res
	f.dirty = true
	return res
}

// downloadCommons fetches a small raster thumbnail: the original SVGs are
// often hundreds of kB each, far too heavy for 290 table-row icons.
func (f *fetcher) downloadCommons(name string) ([]byte, error) {
	return f.get("https://commons.wikimedia.org/wiki/Special:FilePath/" + url.PathEscape(name) + "?width=64")
}

// coatHeight is the stored image height: the coats render at 18-20 px, so
// 48 px covers high-density screens, while Commons serves nothing smaller
// than 120 px wide.
const coatHeight = 48

// shrinkPNG scales an image down to coatHeight, keeping its aspect ratio.
// Images already that small are returned unchanged.
func shrinkPNG(data []byte) ([]byte, error) {
	src, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	b := src.Bounds()
	if b.Dy() <= coatHeight {
		return data, nil
	}
	width := max(1, b.Dx()*coatHeight/b.Dy())
	dst := image.NewNRGBA(image.Rect(0, 0, width, coatHeight))
	draw.CatmullRom.Scale(dst, dst.Bounds(), src, b, draw.Src, nil)
	var out bytes.Buffer
	enc := png.Encoder{CompressionLevel: png.BestCompression}
	if err := enc.Encode(&out, dst); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

// shrinkExisting rewrites every PNG in dir at coatHeight, without any
// network access.
func shrinkExisting(dir string) {
	paths, err := filepath.Glob(filepath.Join(dir, "*.png"))
	if err != nil {
		panic(err)
	}
	for _, path := range paths {
		data, err := os.ReadFile(path)
		if err != nil {
			panic(err)
		}
		small, err := shrinkPNG(data)
		if err != nil {
			fmt.Fprintf(os.Stderr, "WARN %s: %v\n", path, err)
			continue
		}
		if err := os.WriteFile(path, small, 0o644); err != nil {
			panic(err)
		}
	}
	fmt.Printf("Shrunk %d images in %s\n", len(paths), dir)
}

type reviewRow struct {
	Plz    string
	Town   string
	Canton string
	Res    resolution
	Saved  bool
}

func writeReview(path string, rows []reviewRow) error {
	var b strings.Builder
	b.WriteString(`<!doctype html><meta charset="utf-8"><title>Coats of arms review</title>
<style>
body{font-family:sans-serif}
table{border-collapse:collapse}
td,th{border:1px solid #ccc;padding:4px 8px;text-align:left}
img{height:40px}
</style>
<h1>Coats of arms review</h1>
<p>Wrong match? Add <code>"plz": "Qxxxx"</code> (or <code>""</code> to suppress)
to <code>cmd/fetchcoats/data/coats-overrides.json</code> and re-run <code>go run ./cmd/fetchcoats</code>.</p>
<table><tr><th>PLZ</th><th>Town</th><th>Canton</th><th>Match</th><th>Description</th><th>Image</th><th>Note</th></tr>
`)
	for _, r := range rows {
		img := ""
		if r.Saved {
			img = fmt.Sprintf(`<img src="../apps/web/public/flags/towns/%s.png" alt="">`, r.Plz)
		}
		match := ""
		if r.Res.QID != "" {
			match = fmt.Sprintf(`<a href="https://www.wikidata.org/wiki/%s">%s</a> %s`,
				r.Res.QID, r.Res.QID, html.EscapeString(r.Res.Label))
		}
		fmt.Fprintf(&b, "<tr><td>%s</td><td>%s</td><td>%s</td><td>%s</td><td>%s</td><td>%s</td><td>%s</td></tr>\n",
			r.Plz, html.EscapeString(r.Town), r.Canton, match,
			html.EscapeString(r.Res.Description), img, html.EscapeString(r.Res.Note))
	}
	b.WriteString("</table>\n")
	return os.WriteFile(path, []byte(b.String()), 0o644)
}

func loadJSON[T any](path string, out *T) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	return json.Unmarshal(data, out)
}

func main() {
	input := flag.String("input", "./apps/web/public/data/plz-siteswaps.json", "PLZ dataset")
	outDir := flag.String("out", "./apps/web/public/flags/towns", "output directory")
	overridesPath := flag.String("overrides", "./cmd/fetchcoats/data/coats-overrides.json",
		"plz->QID override file (\"\" QID suppresses a town)")
	cachePath := flag.String("cache", "./local/wikidata-cache.json", "resolution cache file")
	reviewPath := flag.String("review", "./local/coats-review.html", "HTML review report")
	force := flag.Bool("force", false, "refetch images that already exist")
	delay := flag.Duration("delay", 300*time.Millisecond, "delay between requests")
	verbose := flag.Bool("verbose", false, "log every town")
	shrink := flag.Bool("shrink", false, "only scale the images already in -out down, then exit")
	flag.Parse()

	if *shrink {
		shrinkExisting(*outDir)
		return
	}

	var dataset plzDataset
	if err := loadJSON(*input, &dataset); err != nil {
		panic(err)
	}
	overrides := map[string]string{}
	if err := loadJSON(*overridesPath, &overrides); err != nil && !os.IsNotExist(err) {
		panic(err)
	}

	f := &fetcher{
		client:  &http.Client{Timeout: 30 * time.Second},
		delay:   *delay,
		cache:   map[string]resolution{},
		verbose: *verbose,
	}
	if err := loadJSON(*cachePath, &f.cache); err != nil && !os.IsNotExist(err) {
		fmt.Fprintf(os.Stderr, "WARN ignoring cache: %v\n", err)
	}
	if err := os.MkdirAll(*outDir, 0o755); err != nil {
		panic(err)
	}

	// towns repeat across PLZ (and PLZ share downloads), fetch each image once
	images := map[string][]byte{}
	rows := make([]reviewRow, 0, len(dataset.Entries))
	saved := 0
	for _, e := range dataset.Entries {
		row := reviewRow{Plz: e.Plz, Town: e.Town, Canton: e.Canton}
		override, hasOverride := overrides[e.Plz]
		if hasOverride && override == "" {
			row.Res.Note = "suppressed by override"
			rows = append(rows, row)
			continue
		}
		row.Res = f.resolve(e.Town, e.Canton, override)
		if row.Res.CoatFile != "" {
			dest := filepath.Join(*outDir, e.Plz+".png")
			if _, err := os.Stat(dest); err == nil && !*force {
				row.Saved = true
			} else {
				img, ok := images[row.Res.CoatFile]
				if !ok {
					var err error
					img, err = f.downloadCommons(row.Res.CoatFile)
					if err == nil {
						img, err = shrinkPNG(img)
					}
					if err != nil {
						row.Res.Note = fmt.Sprintf("download failed: %v", err)
					} else {
						images[row.Res.CoatFile] = img
					}
				}
				if img != nil {
					if err := os.WriteFile(dest, img, 0o644); err != nil {
						panic(err)
					}
					row.Saved = true
				}
			}
		}
		if row.Saved {
			saved++
		}
		if *verbose || !row.Saved {
			fmt.Printf("%-6s %-25s %-8s %s %s\n", e.Plz, e.Town, row.Res.QID, row.Res.Note,
				map[bool]string{true: "saved", false: ""}[row.Saved])
		}
		rows = append(rows, row)
	}

	if f.dirty {
		if err := os.MkdirAll(filepath.Dir(*cachePath), 0o755); err != nil {
			panic(err)
		}
		data, err := json.MarshalIndent(f.cache, "", " ")
		if err != nil {
			panic(err)
		}
		if err := os.WriteFile(*cachePath, data, 0o644); err != nil {
			panic(err)
		}
	}
	if err := writeReview(*reviewPath, rows); err != nil {
		panic(err)
	}
	fmt.Printf("Saved coats for %d/%d entries; review report at %s\n", saved, len(dataset.Entries), *reviewPath)
}
