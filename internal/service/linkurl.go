package service

import (
	"errors"
	"fmt"
	"net/url"
	"strings"
)

// ErrInvalidLinkURL is returned for a link whose URL is not http(s).
var ErrInvalidLinkURL = errors.New("a link must be an http:// or https:// URL")

// maxLinkURLLength bounds a stored link. Browsers stop well before this and
// the column is unbounded text, so without a limit a link is an arbitrary
// blob store.
const maxLinkURLLength = 2048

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
	case "http", "https":
	default:
		return "", fmt.Errorf("%w: %q is not allowed", ErrInvalidLinkURL, u.Scheme)
	}
	if u.Host == "" {
		return "", fmt.Errorf("%w: it has no host", ErrInvalidLinkURL)
	}
	return trimmed, nil
}
