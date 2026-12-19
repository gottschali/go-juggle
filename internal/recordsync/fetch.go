// Package recordsync reads ball, club and ring patterns and their records from
// juggling-records.com into a local, refreshable JSON file (#320). It is
// gentle on purpose: it identifies itself, spaces its requests, reads only
// the pattern list and pattern pages, caches every page on disk and
// refetches one only when the copy is older than a week.
package recordsync

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/gottschali/go-juggle/internal/edgesync"
)

// BaseURL is the site; the bare domain only redirects.
const BaseURL = "https://www.juggling-records.com"

// Fetcher is a polite client with an on-disk cache.
type Fetcher struct {
	BaseURL   string
	UserAgent string
	Delay     time.Duration // pause between network requests
	CacheDir  string        // raw pages live here; empty disables caching
	MaxAge    time.Duration // cached pages older than this are refetched
	HTTP      *http.Client

	last   time.Time
	robots []string
	loaded bool
}

func (f *Fetcher) base() string {
	if f.BaseURL != "" {
		return strings.TrimRight(f.BaseURL, "/")
	}
	return BaseURL
}

func (f *Fetcher) pause(ctx context.Context) error {
	if d := f.Delay - time.Since(f.last); d > 0 {
		select {
		case <-time.After(d):
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	f.last = time.Now()
	return nil
}

func (f *Fetcher) do(ctx context.Context, method, rawURL, form string) ([]byte, int, error) {
	if err := f.pause(ctx); err != nil {
		return nil, 0, err
	}
	var body io.Reader
	if form != "" {
		body = strings.NewReader(form)
	}
	req, err := http.NewRequestWithContext(ctx, method, rawURL, body)
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("User-Agent", f.UserAgent)
	if form != "" {
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	}
	client := f.HTTP
	if client == nil {
		client = &http.Client{Timeout: 30 * time.Second}
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = resp.Body.Close() }()
	b, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	return b, resp.StatusCode, err
}

func (f *Fetcher) loadRobots(ctx context.Context) error {
	if f.loaded {
		return nil
	}
	b, status, err := f.do(ctx, http.MethodGet, f.base()+"/robots.txt", "")
	if err != nil {
		return err
	}
	if status >= 500 || status == http.StatusTooManyRequests {
		return fmt.Errorf("recordsync: robots.txt: status %d", status)
	}
	// The site answers 302 to its 404 page: no robots.txt, nothing disallowed.
	if status == http.StatusOK {
		f.robots = edgesync.ParseRobots(string(b))
	}
	f.loaded = true
	return nil
}

// Page returns a pattern page, `/pattern?p=<id>`, from the cache when it is
// fresh enough.
func (f *Fetcher) Page(ctx context.Context, id int) ([]byte, error) {
	cache := ""
	if f.CacheDir != "" {
		cache = filepath.Join(f.CacheDir, "pattern-"+strconv.Itoa(id)+".html")
		if st, err := os.Stat(cache); err == nil && time.Since(st.ModTime()) < f.MaxAge {
			return os.ReadFile(cache)
		}
	}
	b, err := f.fetch(ctx, http.MethodGet, "/pattern?p="+strconv.Itoa(id), "")
	if err != nil {
		return nil, err
	}
	return b, f.store(cache, b)
}

// Kind is one of the site's prop lists.
type Kind struct {
	Prop string // the app's prop_kind
	code string // the site's search value
	word string // the word in the site's pattern names: "3 club cascade"
}

// Kinds are the solo lists the app reads; the first, balls, is the default.
var Kinds = []Kind{{"balls", "b", "ball"}, {"clubs", "c", "club"}, {"rings", "r", "ring"}}

// KindOf returns the list of an app prop, false for one the site's lists
// don't cover.
func KindOf(prop string) (Kind, bool) {
	for _, k := range Kinds {
		if k.Prop == prop {
			return k, true
		}
	}
	return Kind{}, false
}

// List returns the list of every solo pattern of a kind: one POST to the
// site's own search endpoint, all prop counts expanded.
func (f *Fetcher) List(ctx context.Context, k Kind) ([]byte, error) {
	cache := ""
	if f.CacheDir != "" {
		cache = filepath.Join(f.CacheDir, k.word+"-list.html")
		if st, err := os.Stat(cache); err == nil && time.Since(st.ModTime()) < f.MaxAge {
			return os.ReadFile(cache)
		}
	}
	form := url.Values{"solo": {"1"}, "passing": {"0"}, "props": {k.code}, "min": {"1"}, "max": {"24"}, "keywords": {""}}
	expand := make([]string, 24)
	for i := range expand {
		expand[i] = strconv.Itoa(i + 1)
	}
	form.Set("expand", strings.Join(expand, ","))
	b, err := f.fetch(ctx, http.MethodPost, "/res/items/search_results", form.Encode())
	if err != nil {
		return nil, err
	}
	return b, f.store(cache, b)
}

func (f *Fetcher) fetch(ctx context.Context, method, pathAndQuery, form string) ([]byte, error) {
	if err := f.loadRobots(ctx); err != nil {
		return nil, err
	}
	if !edgesync.RobotsAllows(f.robots, pathAndQuery) {
		return nil, fmt.Errorf("recordsync: robots.txt disallows %s", pathAndQuery)
	}
	b, status, err := f.do(ctx, method, f.base()+pathAndQuery, form)
	if err != nil {
		return nil, err
	}
	if status != http.StatusOK {
		return nil, fmt.Errorf("recordsync: %s: status %d", pathAndQuery, status)
	}
	return b, nil
}

func (f *Fetcher) store(path string, b []byte) error {
	if path == "" {
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	return os.WriteFile(path, b, 0o644)
}
