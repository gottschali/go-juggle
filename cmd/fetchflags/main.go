// fetchflags downloads the 26 Swiss canton flags from Wikimedia Commons
// into apps/web/public/flags/cantons/<CODE>.svg for the PLZ Siteswaps page.
package main

import (
	"flag"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// Wikimedia rejects plain tool UAs from some networks; the standard
// self-identifying crawler format passes and still satisfies their policy.
const userAgent = "Mozilla/5.0 (compatible; go-juggle-fetcher/1.0; +https://github.com/gottschali/go-juggle)"

// cantonFlags maps the canton code used in the PLZ dataset to the flag's
// filename on Wikimedia Commons.
var cantonFlags = map[string]string{
	"AG": "Flag of Canton of Aargau.svg",
	"AI": "Flag of Canton of Appenzell Innerrhoden.svg",
	"AR": "Flag of Canton of Appenzell Ausserrhoden.svg",
	"BE": "Flag of Canton of Bern.svg",
	"BL": "Flag of Canton of Basel-Landschaft.svg",
	"BS": "Flag of Canton of Basel.svg",
	"FR": "Flag of Canton of Fribourg.svg",
	"GE": "Flag of Canton of Geneva.svg",
	"GL": "Flag of Canton of Glarus.svg",
	"GR": "Flag of Canton of Graubünden.svg",
	"JU": "Flag of Canton of Jura.svg",
	"LU": "Flag of Canton of Lucerne.svg",
	"NE": "Flag of Canton of Neuchâtel.svg",
	"NW": "Flag of Canton of Nidwalden.svg",
	"OW": "Flag of Canton of Obwalden.svg",
	"SG": "Flag of Canton of Sankt Gallen.svg",
	"SH": "Flag of Canton of Schaffhausen.svg",
	"SO": "Flag of Canton of Solothurn.svg",
	"SZ": "Flag of Canton of Schwyz.svg",
	"TG": "Flag of Canton of Thurgau.svg",
	"TI": "Flag of Canton of Ticino.svg",
	"UR": "Flag of Canton of Uri.svg",
	"VD": "Flag of Canton of Vaud.svg",
	"VS": "Flag of Canton of Valais.svg",
	"ZG": "Flag of Canton of Zug.svg",
	"ZH": "Flag of Canton of Zürich.svg",
}

func fetchCommonsFile(client *http.Client, name string) ([]byte, error) {
	// Special:FilePath redirects to the current upload URL for a file
	reqURL := "https://commons.wikimedia.org/wiki/Special:FilePath/" + url.PathEscape(name)
	req, err := http.NewRequest(http.MethodGet, reqURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", userAgent)
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer func() {
		_ = resp.Body.Close()
	}()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%s: %s", name, resp.Status)
	}
	data, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	if !strings.Contains(strings.ToLower(string(data[:min(200, len(data))])), "<svg") &&
		!strings.Contains(strings.ToLower(string(data[:min(200, len(data))])), "<?xml") {
		return nil, fmt.Errorf("%s: response does not look like SVG", name)
	}
	return data, nil
}

func main() {
	outDir := flag.String("out", "./apps/web/public/flags/cantons", "output directory")
	force := flag.Bool("force", false, "refetch files that already exist")
	delay := flag.Duration("delay", 200*time.Millisecond, "delay between requests")
	flag.Parse()

	if err := os.MkdirAll(*outDir, 0o755); err != nil {
		panic(err)
	}
	client := &http.Client{Timeout: 30 * time.Second}

	codes := make([]string, 0, len(cantonFlags))
	for code := range cantonFlags {
		codes = append(codes, code)
	}
	sort.Strings(codes)

	failures := 0
	for _, code := range codes {
		dest := filepath.Join(*outDir, code+".svg")
		if !*force {
			if _, err := os.Stat(dest); err == nil {
				fmt.Println("skip", code, "(exists)")
				continue
			}
		}
		data, err := fetchCommonsFile(client, cantonFlags[code])
		if err != nil {
			fmt.Fprintln(os.Stderr, "FAIL", code, err)
			failures++
			continue
		}
		if err := os.WriteFile(dest, data, 0o644); err != nil {
			panic(err)
		}
		fmt.Printf("ok   %s <- %s (%d bytes)\n", code, cantonFlags[code], len(data))
		time.Sleep(*delay)
	}
	if failures > 0 {
		os.Exit(1)
	}
}
