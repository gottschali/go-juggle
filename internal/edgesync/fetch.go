package edgesync

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

// BaseURL is Edge's site.
const BaseURL = "https://jugglingedge.com"

// allowedPaths is the whole of what this package reads. Anything else,
// profile and user pages above all, is refused before a request is made,
// whatever robots.txt says.
var allowedPaths = []string{"/events.php", "/event.php", "/feeds/latestevents.xml"}

// Fetcher is a polite client for Edge: it identifies itself, spaces its
// requests, reads only allowedPaths, and obeys the "*" group of robots.txt.
type Fetcher struct {
	BaseURL   string
	UserAgent string
	// Delay is the pause between requests; a few seconds in production.
	Delay time.Duration
	HTTP  *http.Client

	mu     sync.Mutex
	last   time.Time
	robots []string // Disallow patterns of the "*" group; nil until loaded
	loaded bool
}

func (f *Fetcher) base() string {
	if f.BaseURL != "" {
		return strings.TrimRight(f.BaseURL, "/")
	}
	return BaseURL
}

func (f *Fetcher) pause(ctx context.Context) error {
	f.mu.Lock()
	defer f.mu.Unlock()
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

// get performs one request without the checks; the robots fetch uses it.
func (f *Fetcher) get(ctx context.Context, rawURL string) ([]byte, int, error) {
	if err := f.pause(ctx); err != nil {
		return nil, 0, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("User-Agent", f.UserAgent)
	client := f.HTTP
	if client == nil {
		client = &http.Client{Timeout: 30 * time.Second}
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = resp.Body.Close() }()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	return body, resp.StatusCode, err
}

// StatusError is a non-200 answer from Edge.
type StatusError struct {
	URI    string
	Status int
}

func (e *StatusError) Error() string {
	return fmt.Sprintf("edgesync: %s: status %d", e.URI, e.Status)
}

// Gone reports a page that no longer exists (404 or 410), as opposed to a
// block or rate limit.
func (e *StatusError) Gone() bool {
	return e.Status == http.StatusNotFound || e.Status == http.StatusGone
}

// Fetch returns the body of a page under the site, after checking the path
// against the allow-list and robots.txt. Any non-200 is an error, so a 403
// or 429 stops the caller instead of being retried.
func (f *Fetcher) Fetch(ctx context.Context, pathAndQuery string) ([]byte, error) {
	u, err := url.Parse(pathAndQuery)
	if err != nil || u.IsAbs() {
		return nil, fmt.Errorf("edgesync: refusing %q", pathAndQuery)
	}
	allowed := false
	for _, p := range allowedPaths {
		if u.Path == p {
			allowed = true
		}
	}
	if !allowed {
		return nil, fmt.Errorf("edgesync: %s is not on the allow-list", u.Path)
	}
	if err := f.loadRobots(ctx); err != nil {
		return nil, err
	}
	if !RobotsAllows(f.robots, u.RequestURI()) {
		return nil, fmt.Errorf("edgesync: robots.txt disallows %s", u.RequestURI())
	}
	body, status, err := f.get(ctx, f.base()+u.RequestURI())
	if err != nil {
		return nil, err
	}
	if status != http.StatusOK {
		return nil, &StatusError{URI: u.RequestURI(), Status: status}
	}
	return body, nil
}

func (f *Fetcher) loadRobots(ctx context.Context) error {
	if f.loaded {
		return nil
	}
	body, status, err := f.get(ctx, f.base()+"/robots.txt")
	if err != nil {
		return err
	}
	if status >= 500 || status == http.StatusTooManyRequests {
		return fmt.Errorf("edgesync: robots.txt: status %d", status)
	}
	if status == http.StatusOK {
		f.robots = ParseRobots(string(body))
	}
	f.loaded = true
	return nil
}

// ParseRobots returns the rules of the "*" group: Disallow patterns as
// written and Allow patterns with a "+" prefix. RobotsAllows resolves them.
func ParseRobots(txt string) []string {
	var rules []string
	inStar, sawRule := false, false
	for line := range strings.SplitSeq(txt, "\n") {
		if i := strings.Index(line, "#"); i >= 0 {
			line = line[:i]
		}
		key, val, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		key, val = strings.ToLower(strings.TrimSpace(key)), strings.TrimSpace(val)
		switch key {
		case "user-agent":
			if sawRule {
				inStar, sawRule = false, false
			}
			if val == "*" {
				inStar = true
			}
		case "disallow":
			sawRule = true
			if inStar && val != "" {
				rules = append(rules, val)
			}
		case "allow":
			sawRule = true
			if inStar && val != "" {
				rules = append(rules, "+"+val)
			}
		}
	}
	return rules
}

// RobotsAllows applies the longest-match rule of RFC 9309, with "*" and
// "$" wildcards, to the rules ParseRobots returned.
func RobotsAllows(rules []string, requestURI string) bool {
	best, allow := -1, true
	for _, r := range rules {
		a := true
		if strings.HasPrefix(r, "+") {
			r = r[1:]
		} else {
			a = false
		}
		if robotsMatch(r, requestURI) && len(r) > best {
			best, allow = len(r), a
		}
	}
	return allow
}

func robotsMatch(pattern, s string) bool {
	anchored := strings.HasSuffix(pattern, "$")
	pattern = strings.TrimSuffix(pattern, "$")
	parts := strings.Split(pattern, "*")
	if !strings.HasPrefix(s, parts[0]) {
		return false
	}
	pos := len(parts[0])
	for i, p := range parts[1:] {
		if anchored && i == len(parts)-2 {
			// The last piece must sit at the very end.
			return len(s)-len(p) >= pos && strings.HasSuffix(s, p)
		}
		j := strings.Index(s[pos:], p)
		if j < 0 {
			return false
		}
		pos += j + len(p)
	}
	return !anchored || pos == len(s)
}
