package web

import (
	"net/http"
	"strings"
)

// The siteswap worker needs wasm-unsafe-eval to compile the module.
// Allow inline styles for Mantine's CSS variables and React style attributes.
//
// The maps use OpenStreetMap tiles and geo.admin.ch geocoding. The tracker
// fetches its pose model from Google Storage. Three.js fetches embedded
// mannequin textures through blob URLs. Video links and embeds load on
// demand.
var contentSecurityPolicy = strings.Join([]string{
	"default-src 'self'",
	"script-src 'self' 'wasm-unsafe-eval'",
	"style-src 'self' 'unsafe-inline'",
	"img-src 'self' data: blob: https://*.tile.openstreetmap.org",
	"font-src 'self' data:",
	"connect-src 'self' blob: https://api3.geo.admin.ch https://storage.googleapis.com",
	"media-src 'self' blob: https:",
	"worker-src 'self'",
	"frame-src https://www.instagram.com https://www.youtube-nocookie.com https://ko-fi.com",
	"object-src 'none'",
	"base-uri 'self'",
	"form-action 'self'",
	"frame-ancestors 'none'",
}, "; ")

// permissionsPolicy keeps the powerful features to the app's own pages:
// the microphone (audio counter), camera (video practice) and location (a
// practice session's place) can't be handed on to an embedded frame, and
// payment and USB, which nothing uses, are off. Features the video embeds
// ask for (fullscreen, encrypted-media, picture-in-picture) keep their
// defaults.
var permissionsPolicy = strings.Join([]string{
	"camera=(self)",
	"microphone=(self)",
	"geolocation=(self)",
	"payment=()",
	"usb=()",
}, ", ")

// securityHeaders sets the response headers every page and file of the app
// gets. HSTS only takes effect over HTTPS, so plain-HTTP local development
// is unaffected; it leaves out includeSubDomains, as other subdomains of
// the deployment's domain need not be ours to promise HTTPS for.
func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", contentSecurityPolicy)
		h.Set("Strict-Transport-Security", "max-age=31536000")
		h.Set("Cross-Origin-Opener-Policy", "same-origin")
		h.Set("X-Frame-Options", "DENY")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		h.Set("Permissions-Policy", permissionsPolicy)
		next.ServeHTTP(w, r)
	})
}

// cacheHeaders says how long a browser (and a CDN in front) may keep what
// the server sends without asking again. The build's /assets/ carry a
// content hash in their names, so a changed file is a new URL and the old
// one can be kept for good. Every other file of the app (index.html, the
// service worker, the unhashed wasm module and data) is revalidated on each
// use, which costs a 304 rather than a stale app after a deploy. The API
// sets its own (none, so far).
func cacheHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path := r.URL.Path
		switch {
		case strings.HasPrefix(path, apiPrefix+"/"):
		case path == mcpPath:
			w.Header().Set("Cache-Control", "no-store")
		case strings.HasPrefix(path, "/assets/"):
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		default:
			w.Header().Set("Cache-Control", "no-cache")
		}
		next.ServeHTTP(w, r)
	})
}
