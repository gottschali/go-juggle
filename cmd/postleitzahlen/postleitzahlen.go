// experiment: find swiss postleitzahlen (postal codes) that are valid siteswaps
package main

import (
	"encoding/csv"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/gottschali/go-juggle/internal/siteswapsvc"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}

// returns all unique uniqueRotations of a string
func uniqueRotations(s string) []string {
	// e.g. 1234 -> 1234, 2341, 3412, 4123
	rotations := make([]string, len(s))
	for i := range s {
		rotations[i] = s[i:] + s[:i]
	}
	slices.Sort(rotations)
	return slices.Compact(rotations)
}

type zipInfo struct {
	Ort    string
	Kanton string
}

func readSchweizerPostleitzahlen(path string) map[string]zipInfo {
	file, err := os.Open(path)
	check(err)
	reader := csv.NewReader(file)
	reader.Comma = ';'
	_, err = reader.Read() // skip header line
	check(err)
	res := make(map[string]zipInfo)
	for {
		record, err := reader.Read()
		if err != nil {
			break // EOF or error
		}
		if len(record) < 3 {
			panic(fmt.Sprintf("Invalid record: %v", record))
		}
		zip := record[0]
		if len(zip) != 4 {
			panic(fmt.Sprintf("Invalid zip code length: %s", zip))
		}
		res[zip] = zipInfo{
			Ort:    record[1],
			Kanton: record[2],
		}
		if verbose {
			fmt.Printf("%s, %s, %s\n", zip, record[1], record[2])
		}
	}
	return res
}

func genPostleitzahlSiteswaps() []string {
	// a pattern o period 4 can have at most how many props?
	// well mostly limited by max height, in this case 9 (9999)
	// it can only have 1 props (1111), so for completeness we
	// consider 1-9 props
	siteswaps := []string{}
	for n := 1; n <= 9; n++ {
		res, err := siteswapsvc.NewSiteswapService().GeneratePatterns(
			siteswapsvc.GenerateParams{
				Props:  strconv.Itoa(n),
				Height: "0-9",
				Period: "4-4",
			})
		check(err)
		for _, s := range res.Siteswaps {
			rots := uniqueRotations(s.Notation)
			siteswaps = append(siteswaps, rots...)
			if verbose {
				fmt.Println(s.Notation, "with rotations", rots[1:])
			}
		}
	}
	slices.Sort(siteswaps)
	return siteswaps
}

// matchedPlz is a postal code that is a valid siteswap.
type matchedPlz struct {
	Plz        string
	Town       string
	Canton     string
	Normalized string
	Balls      int
}

func matchPostleitzahlen(siteswaps []string, postleitzahlen map[string]zipInfo) []matchedPlz {
	matches := []matchedPlz{}
	for _, s := range siteswaps {
		zip, ok := postleitzahlen[s]
		if !ok {
			continue
		}
		n, err := siteswap.NewVanilla(s)
		check(err)
		// Normalize returns a new siteswap, it does not mutate n
		matches = append(matches, matchedPlz{
			Plz:        s,
			Town:       zip.Ort,
			Canton:     zip.Kanton,
			Normalized: n.Normalize().String(),
			Balls:      n.Props(),
		})
	}
	return matches
}

func writeCsv(path string, matches []matchedPlz) {
	f, err := os.Create(path)
	check(err)
	defer func() {
		check(f.Close())
	}()
	w := csv.NewWriter(f)
	for _, m := range matches {
		check(w.Write([]string{m.Plz, m.Town, m.Canton, m.Normalized}))
	}
	w.Flush()
	check(w.Error())
}

func printGroupings(matches []matchedPlz) {
	bySiteswap := make(map[string][]matchedPlz)
	byKanton := make(map[string][]string)
	for _, m := range matches {
		fmt.Printf("%s; %s; %s; %s\n", m.Plz, m.Town, m.Canton, m.Normalized)
		bySiteswap[m.Normalized] = append(bySiteswap[m.Normalized], m)
		byKanton[m.Canton] = append(byKanton[m.Canton], m.Normalized)
	}
	fmt.Println(strings.Repeat("=", 80))
	for s, zips := range bySiteswap {
		fmt.Printf("%s: ", s)
		for _, zip := range zips {
			fmt.Printf("%s (%s), ", zip.Town, zip.Canton)
		}
		fmt.Print("\n")
	}
	fmt.Println(strings.Repeat("=", 80))
	for k, sites := range byKanton {
		fmt.Printf("%s: ", k)
		for _, s := range sites {
			fmt.Printf("%s, ", s)
		}
		fmt.Print("\n")
	}
}

// plzEntry is one row of the enriched JSON dataset consumed by the frontend.
type plzEntry struct {
	Plz      string   `json:"plz"`
	Town     string   `json:"town"`
	Canton   string   `json:"canton"`
	Siteswap string   `json:"siteswap"`
	Balls    int      `json:"balls"`
	Lat      *float64 `json:"lat"`
	Lon      *float64 `json:"lon"`
}

type plzDataset struct {
	GeneratedAt string     `json:"generatedAt"`
	Source      string     `json:"source"`
	Entries     []plzEntry `json:"entries"`
}

// manualCoords covers PLZ that geo.admin.ch cannot resolve at all,
// e.g. localities absorbed into another municipality.
var manualCoords = map[string]geoResult{
	"6662": {Lat: 46.2019, Lon: 8.6225, Label: "Russo (manual)"},
}

func enrichViaMunicipality(geo *geoClient, m matchedPlz) (geoResult, bool) {
	if r, ok := manualCoords[m.Plz]; ok {
		return r, true
	}
	results, err := geo.locateMunicipality(m.Town)
	if err != nil {
		fmt.Fprintf(os.Stderr, "WARN plz=%s town=%s: municipality geocoding failed: %v\n", m.Plz, m.Town, err)
		return geoResult{}, false
	}
	return pickMunicipality(results, m.Town, m.Canton)
}

func enrich(matches []matchedPlz, geo *geoClient) []plzEntry {
	entries := make([]plzEntry, 0, len(matches))
	for _, m := range matches {
		entry := plzEntry{
			Plz:      m.Plz,
			Town:     m.Town,
			Canton:   m.Canton,
			Siteswap: m.Normalized,
			Balls:    m.Balls,
		}
		results, err := geo.locate(m.Plz)
		switch {
		case err != nil:
			fmt.Fprintf(os.Stderr, "WARN plz=%s town=%s: geocoding failed: %v\n", m.Plz, m.Town, err)
		case len(results) == 0:
			// some PLZ (e.g. 4000 Basel) have no zipcode entry; fall
			// back to a strict municipality search
			if r, ok := enrichViaMunicipality(geo, m); ok {
				lat, lon := r.Lat, r.Lon
				entry.Lat, entry.Lon = &lat, &lon
			} else {
				fmt.Fprintf(os.Stderr, "WARN plz=%s town=%s: no geocoding results\n", m.Plz, m.Town)
			}
		default:
			r, exact := pickResult(results, m.Town)
			if !exact {
				_, apiTown := parseLabel(r.Label)
				fmt.Fprintf(os.Stderr, "WARN plz=%s: no exact town match, csv=%q api=%q (of %d results)\n",
					m.Plz, m.Town, apiTown, len(results))
			}
			lat, lon := r.Lat, r.Lon
			entry.Lat, entry.Lon = &lat, &lon
		}
		entries = append(entries, entry)
	}
	return entries
}

func writeJSON(path string, entries []plzEntry) {
	check(os.MkdirAll(filepath.Dir(path), 0o755))
	data, err := json.MarshalIndent(plzDataset{
		GeneratedAt: time.Now().UTC().Format(time.RFC3339),
		Source:      "geo.admin.ch SearchServer",
		Entries:     entries,
	}, "", " ")
	check(err)
	check(os.WriteFile(path, append(data, '\n'), 0o644))
}

var verbose = false

func main() {
	flag.BoolVar(&verbose, "verbose", false, "print progress details")
	csvOut := flag.String("csv-out", "./cmd/postleitzahlen/data/Siteswap-Postleitzahlen.csv", "CSV output path")
	jsonOut := flag.String("json-out", "",
		"enriched JSON output path (e.g. ./apps/web/public/data/plz-siteswaps.json); empty skips geocoding")
	cachePath := flag.String("cache", "./local/geoadmin-cache.json", "geo.admin.ch response cache file")
	delay := flag.Duration("delay", 200*time.Millisecond, "delay between geo.admin.ch requests")
	flag.Parse()

	siteswaps := genPostleitzahlSiteswaps()
	fmt.Println("Found", len(siteswaps), "theoretically valid postleitzahl siteswaps out of ", 10_000-1_000)

	// https://rechnerli.ch/postleitzahlen-schweiz/
	path := "./cmd/postleitzahlen/data/Postleitzahlen-Schweiz.csv"
	postleizahlen := readSchweizerPostleitzahlen(path)
	fmt.Println("Read", len(postleizahlen), "swiss postleitzahlen from", path)

	matches := matchPostleitzahlen(siteswaps, postleizahlen)
	fmt.Println(strings.Repeat("=", 80))
	writeCsv(*csvOut, matches)
	printGroupings(matches)
	fmt.Println("Could find corresponding postleitzahl for ", len(matches), "siteswaps.")

	if *jsonOut == "" {
		return
	}
	geo := newGeoClient(geoAdminBaseURL, *cachePath, *delay)
	entries := enrich(matches, geo)
	if err := geo.saveCache(); err != nil {
		fmt.Fprintf(os.Stderr, "WARN saving cache: %v\n", err)
	}
	writeJSON(*jsonOut, entries)
	located := 0
	for _, e := range entries {
		if e.Lat != nil {
			located++
		}
	}
	fmt.Printf("Wrote %d entries (%d with coordinates) to %s\n", len(entries), located, *jsonOut)
}
