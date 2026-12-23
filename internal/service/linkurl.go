package service

import (
	"errors"
	"fmt"
	"net/url"
	"regexp"
	"strings"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

// ErrInvalidLinkURL is returned for a link whose URL is not http(s).
var ErrInvalidLinkURL = errors.New("a link must be an http:// or https:// URL")

// maxLinkURLLength bounds a stored link. Browsers stop well before this and
// the column is unbounded text, so without a limit a link is an arbitrary
// blob store.
const maxLinkURLLength = 2048
const httpsScheme = "https"

// ValidateLinkURL checks a user-supplied link before it is stored.
//
// The rule lives here rather than only in the HTTP request schema because
// links reach the database by more than one route: the trick-link endpoint
// validates its own body, but the practice-CSV import carries video URLs
// that no schema constrains. Stored links are rendered as the href of an
// anchor and the src of an image, and a trick on a public list is readable
// by every other user, so a scheme like javascript: or data: lands in
// someone else's page. React blocks javascript: hrefs today, which makes
// that incidental rather than intended; this makes the rule the same
// wherever a link comes from.
func ValidateLinkURL(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", fmt.Errorf("%w: it is empty", ErrInvalidLinkURL)
	}
	if len(trimmed) > maxLinkURLLength {
		return "", fmt.Errorf("%w: it is longer than %d characters", ErrInvalidLinkURL, maxLinkURLLength)
	}
	u, err := url.Parse(trimmed)
	if err != nil {
		return "", fmt.Errorf("%w: %w", ErrInvalidLinkURL, err)
	}
	// Compared lowercased: scheme is case-insensitive, so JavaScript: and
	// HTTP: both have to be judged on the same footing.
	switch strings.ToLower(u.Scheme) {
	case "http", httpsScheme:
	default:
		return "", fmt.Errorf("%w: %q is not allowed", ErrInvalidLinkURL, u.Scheme)
	}
	if u.Host == "" {
		return "", fmt.Errorf("%w: it has no host", ErrInvalidLinkURL)
	}
	return trimmed, nil
}

var youtubeID = regexp.MustCompile(`^[a-zA-Z0-9_-]{11}$`)

// videoKey treats watch, share and Shorts URLs as the same video without
// changing the stored playback format or conflating arbitrary signed URLs.
func videoKey(raw string) string {
	u, err := url.Parse(raw)
	if err != nil || u.User != nil || u.Scheme != httpsScheme {
		return raw
	}
	path := strings.TrimSuffix(u.Path, "/")
	var id string
	switch strings.ToLower(u.Host) {
	case "youtu.be":
		id = strings.TrimPrefix(path, "/")
	case "youtube.com", "www.youtube.com", "m.youtube.com":
		switch {
		case path == "/watch":
			id = u.Query().Get("v")
		case strings.HasPrefix(path, "/shorts/"):
			id = strings.TrimPrefix(path, "/shorts/")
		case strings.HasPrefix(path, "/embed/"):
			id = strings.TrimPrefix(path, "/embed/")
		}
	case "instagram.com", "www.instagram.com", "m.instagram.com":
		if parts := strings.Split(path, "/"); len(parts) == 3 && (parts[1] == "p" || parts[1] == "reel") && parts[2] != "" {
			return "instagram:" + parts[2]
		}
	}
	if youtubeID.MatchString(id) {
		return "youtube:" + id
	}
	return raw
}

func containsLink(links []dbgen.TrickLink, url string) bool {
	key := videoKey(url)
	for _, l := range links {
		if l.Kind == dbgen.LinkKindMedia && videoKey(l.Url) == key {
			return true
		}
	}
	return false
}
