package web

import (
	"net/http"
	"strings"
)

// contentSecurityPolicy lists what the frontend loads, and from where:
//   - script-src: the bundles, plus 'wasm-unsafe-eval' for the siteswap
//     module the worker compiles. No inline script: the service worker is
//     registered from registerSW.js (vite.config.ts, injectRegister).
//   - style-src: Mantine writes its CSS variables into a <style> tag and
//     React sets style attributes, so inline styles stay allowed.
//   - img-src: OpenStreetMap tiles under the PLZ and mountain maps; data:
//     and blob: for generated images and downloads.
//   - connect-src: geo.admin.ch, which geocodes the PLZ radius filter, and
//     storage.googleapis.com, where the video tracker's pose model comes
//     from (once, then it is cached); blob: for the textures packed into
//     the 3D animator's mannequin model, which three.js's GLTF loader
//     fetches from blob URLs it makes for them.
//   - media-src: user-linked HTTPS videos, loaded only on request.
//   - frame-src: opt-in video players and the Ko-fi donation embed.
//   - frame-ancestors: no one embeds the app (with X-Frame-Options for
//     older browsers).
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
