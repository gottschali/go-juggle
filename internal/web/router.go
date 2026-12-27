// Package web sets up the web routes for the application
package web

import (
	"context"
	"io"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humago"
	"github.com/gottschali/go-juggle/internal/blobstore"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	mcpserver "github.com/gottschali/go-juggle/internal/mcp"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/gottschali/go-juggle/internal/siteswapsvc"
	"github.com/gottschali/go-juggle/internal/webpush"
)

const (
	apiPrefix    = "/api"
	apiVersion   = "v1"
	apiBase      = apiPrefix + "/" + apiVersion
	mcpPath      = "/mcp"
	manifestPath = "/manifest.webmanifest"
)

// appFiles is the built frontend. Every file in it is served at its own
// path (the hashed bundles, the wasm module, the PWA files, whatever
// apps/web/public holds), so a new folder there needs no route here.
var appFiles http.FileSystem = http.Dir("./static/app")

// Deps bundles the optional, DB-backed dependencies NewHandler needs.
// Queries is nil when no DATABASE_URL is configured, in which case the
// DB-backed route groups (auth, tricks, tags, lists, ...) are not
// registered at all — the siteswap-only endpoints work standalone.
type Deps struct {
	Queries *dbgen.Queries
	// DB starts the transactions a few operations need (moving a list
	// item, forking a trick). The pool behind Queries.
	DB service.TxBeginner
	// VAPID is the key web push is sent with; nil without one, and
	// then the server pushes nothing.
	VAPID      *webpush.VAPID
	MediaStore blobstore.Store
	// DevReviewFile is the Library of Juggling animation data the review
	// page saves into (dev_handlers.go), and DevGifCache where it keeps the
	// GIFs it fetched: set only when the server runs for development, and
	// without them there are no dev routes.
	DevReviewFile, DevGifCache string
	// DevAccounts are the seeded logins the dev menu switches between
	// (dev_login.go), by name: set only when the server runs for
	// development, and without them there is no account switch.
	DevAccounts map[string]DevAccount
}

type healthOutput struct {
	Body struct {
		Status string `json:"status" example:"healthy" doc:"Service status"`
	}
}

// NewHandler is the whole server: the API under /api/v1, the repository's
// static files and the built app, behind the compression and the headers
// every response gets (used by cmd/server and cmd/openapi).
func NewHandler(deps Deps) http.Handler {
	mux := http.NewServeMux()

	// The repository's own static files. The built app's are served by
	// the catch-all below, each at the path the build put it (so the
	// service worker and the PWA icons sit at the root, where they must).
	mux.Handle("GET /static/", http.StripPrefix("/static", serveFiles(http.Dir("./static"))))
	mux.HandleFunc("GET /favicon.svg", func(w http.ResponseWriter, r *http.Request) {
		http.ServeFile(w, r, "./static/logo01.svg")
	})
	mux.HandleFunc("GET "+manifestPath, func(w http.ResponseWriter, r *http.Request) {
		// Set explicitly: .webmanifest is not in Go's built-in MIME table.
		w.Header().Set("Content-Type", "application/manifest+json")
		http.ServeFile(w, r, "./static/app"+manifestPath)
	})

	// Keep internal failures (database errors and the like) out of the
	// responses they would otherwise describe themselves in.
	hideServerErrorDetails()

	newAPI(mux, deps)
	mux.HandleFunc("GET "+mediaPath, serveMedia(service.NewMediaService(deps.Queries, deps.DB, deps.MediaStore),
		deps.MediaStore, service.NewAuthService(deps.Queries)))

	mcpPerIP, mcpAll := newIPLimiter(120, time.Minute), newIPLimiter(1000, time.Minute)
	mcpHandler := mcpserver.NewHTTPHandler(mux, mcpserver.Options{
		PublicBaseURL: publicBaseURL(),
		// Public endpoint behind the reverse proxy; auth is Bearer-only.
		DisableLocalhostProtection: true,
	})
	mux.Handle(mcpPath, rateLimitHTTP(mcpPerIP, mcpAll, mcpCORS(mcpHandler)))

	if deps.Queries != nil {
		mux.HandleFunc("GET "+discoveryPath, serveDiscovery(publicBaseURL()))
	}

	if deps.DevReviewFile != "" {
		registerDevRoutes(mux, deps.DevReviewFile, deps.DevGifCache)
	}
	if deps.DevAccounts != nil && deps.Queries != nil {
		registerDevAccountRoute(mux, service.NewAuthService(deps.Queries), deps.DevAccounts)
	}

	mux.HandleFunc("GET "+apiBase, func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, apiBase+"/docs", http.StatusFound)
	})

	// The least specific pattern, so it answers whatever no route above did.
	mux.Handle("/", serveApp(appFiles))

	return recoverPanics(compress(securityHeaders(cacheHeaders(mux))))
}

func publicBaseURL() string {
	if u := strings.TrimSpace(os.Getenv("PUBLIC_URL")); u != "" {
		return strings.TrimRight(u, "/")
	}
	return "https://juggle.ch"
}

// mcpCORS allows browser-based MCP clients and inspectors to connect to /mcp
// without exposing cookies (MCP uses Bearer auth only).
func mcpCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Access-Control-Allow-Origin", "*")
		h.Set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
		h.Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-API-Key, Mcp-Session-Id, Mcp-Protocol-Version")
		h.Set("Access-Control-Expose-Headers", "Mcp-Session-Id")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// newAPI adds the REST API to mux, under apiBase, and returns it.
func newAPI(mux *http.ServeMux, deps Deps) huma.API {
	cfg := huma.DefaultConfig("gojuggle-siteswap-api", apiVersion)
	cfg.Servers = []*huma.Server{{URL: apiBase}}
	cfg.Components.Schemas = huma.NewMapRegistry(schemaRefPrefix, schemaNamer)
	cfg.OnAddOperation = append(cfg.OnAddOperation, allowNullStructPointers)
	api := humago.NewWithPrefix(mux, apiBase, cfg)

	huma.Register(api, huma.Operation{
		OperationID: "health",
		Method:      http.MethodGet,
		Path:        "/health",
		Summary:     "Check the server is up",
	}, func(_ context.Context, _ *struct{}) (*healthOutput, error) {
		resp := &healthOutput{}
		resp.Body.Status = "healthy"
		return resp, nil
	})

	registerSiteswapRoutes(api)
	registerMediaUpload(api, service.NewMediaService(deps.Queries, deps.DB, deps.MediaStore), service.NewAuthService(deps.Queries))

	// DB-backed route groups (auth, tricks, tags, lists, ...) only make
	// sense with a database configured.
	if deps.Queries != nil {
		auth := service.NewAuthService(deps.Queries)
		tricks := service.NewTrickService(deps.Queries, deps.DB)
		lists := service.NewListService(deps.Queries, deps.DB)
		goals := service.NewGoalService(deps.Queries)
		sessions := service.NewPracticeSessionService(deps.DB, deps.Queries)
		plans := service.NewPlanService(deps.DB, deps.Queries, tricks)
		settings := service.NewSettingsService(deps.Queries)

		guests := service.NewGuestMergeService(deps.Queries, deps.DB)
		registerAuthRoutes(api, auth, settings, guests)
		passkeys, err := service.NewPasskeyService(deps.Queries, deps.DB, auth, publicBaseURL())
		if err != nil {
			panic(err) // PUBLIC_URL is not a URL: nothing to start without.
		}
		registerPasskeyRoutes(api, passkeys, auth, settings, guests)
		registerTrickRoutes(api, tricks, lists, auth)
		registerRecordRoute(api, tricks, auth)
		registerListRoutes(api, lists, tricks, auth)
		registerTagRoutes(api, service.NewTagService(deps.Queries), auth)
		registerPracticeRoutes(api, sessions, service.NewPracticeLogService(deps.Queries, deps.DB), auth)
		registerPlanRoutes(api, plans, service.NewCriterionService(deps.Queries, tricks), auth)
		registerPyramidRoutes(api, service.NewPyramidService(deps.DB, deps.Queries), auth)
		registerReviewRoutes(api, service.NewReviewService(deps.DB, deps.Queries, tricks), tricks, plans, sessions, auth)
		registerTemplateRoutes(api, service.NewTemplateService(deps.DB, deps.Queries, tricks), auth)
		registerGoalRoutes(api, goals, tricks, lists, service.NewGoalBatchService(deps.Queries, deps.DB), auth)
		registerStatsRoutes(api, service.NewStatsService(deps.Queries), tricks, sessions, goals, auth)
		registerProfileRoutes(api, service.NewProfileService(deps.Queries), auth)
		registerAchievementRoutes(api, service.NewAchievementShares(deps.Queries, tricks, goals), auth)
		registerRateRoutes(api, service.NewRateService(deps.Queries), auth)
		registerSettingsRoutes(api, settings, auth)
		registerGameRoutes(api, service.NewGameService(deps.Queries), auth)
		registerEdgeRoutes(api, service.NewEdgeService(deps.Queries, deps.DB), auth)
		registerImportRoutes(api, service.NewImportService(deps.Queries, deps.DB), auth)
		recordings := service.NewRecordingService(deps.DB, deps.Queries, tricks)
		registerRecordingRoutes(api, recordings, auth)
		registerDeviceRoutes(api, service.NewDeviceService(deps.DB, deps.Queries), plans, recordings, auth, publicBaseURL())
		registerAdminRoutes(api, service.NewAdminService(deps.Queries, deps.DB), auth)
		registerTriviaRoutes(api, service.NewTriviaService(deps.Queries), auth)
		registerFeedbackRoutes(api, service.NewFeedbackService(deps.Queries, deps.DB), auth)
		registerAnnouncementRoutes(api, service.NewAnnouncementService(deps.Queries), auth)
		registerPushRoutes(api, deps, auth)
	}

	return api
}

// serveApp answers whatever no route did: a file of the built app at its
// path, else the SPA's page for the client-side routes (pageFile). A missing
// API route or file (anything with an extension, or under /static) is a
// 404 rather than the index, so a stale asset URL fails visibly. A
// pattern's info page and a blog post get their link preview tags written
// in (preview.go).
func serveApp(files http.FileSystem) http.Handler {
	server := http.FileServer(files)
	sss := siteswapsvc.NewSiteswapService()
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path := r.URL.Path
		if strings.HasPrefix(path, apiPrefix) {
			notFound(w, r)
			return
		}
		if isFile(files, path) {
			if !serveBrotli(w, r, files, path) {
				server.ServeHTTP(w, r)
			}
			return
		}
		if filepath.Ext(path) != "" || strings.HasPrefix(path, "/static/") || !isFile(files, "/index.html") {
			notFound(w, r)
			return
		}
		// A pattern's info page and a blog post carry their own link preview tags.
		page := pageFile(files, path)
		if head := previewHead(r, sss, files); head != "" {
			if err := servePageWithHead(w, files, page, head); err != nil {
				http.Error(w, "could not read the app", http.StatusInternalServerError)
			}
			return
		}
		if path == "/" && !hasSession(r) && isFile(files, landingPage) {
			if err := serveLandingPage(w, files); err != nil {
				http.Error(w, "could not read the app", http.StatusInternalServerError)
			}
			return
		}
		file := r.Clone(r.Context())
		// The directory, not /index.html: http.FileServer redirects that to "/".
		file.URL.Path, file.URL.RawPath = strings.TrimSuffix(page, "index.html"), ""
		server.ServeHTTP(w, file)
	})
}

// The build prerenders pages' first screens into copies of index.html (the
// prerender plugin in apps/web/vite/startup.ts), so a visit has something to
// read before the app's code arrives: the landing page's, and under pagesDir
// a mini app's own at its path, with subPage for the pages below it.
const (
	landingPage = "/landing.html"
	pagesDir    = "/pages"
	subPage     = "/sub.html"
)

// pageFile is the file of the built app that answers a page's path.
func pageFile(files http.FileSystem, page string) string {
	page = path.Clean("/" + page)
	if file := pagesDir + page + ".html"; isFile(files, file) {
		return file
	}
	for dir := path.Dir(page); dir != "/"; dir = path.Dir(dir) {
		if file := pagesDir + dir + subPage; isFile(files, file) {
			return file
		}
	}
	return "/index.html"
}

// hasSession is whether the request carries a session cookie, valid or not:
// its visitor gets a home of their own at "/", not the landing page.
func hasSession(r *http.Request) bool {
	cookie, err := r.Cookie(sessionCookieName)
	return err == nil && cookie.Value != ""
}

// serveLandingPage writes landingPage without a Last-Modified date or ETag:
// the same URL is index.html once signed in, and a browser revalidating one
// must not be told to keep the other.
func serveLandingPage(w http.ResponseWriter, files http.FileSystem) error {
	f, err := files.Open(landingPage)
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, err = io.Copy(w, f)
	return err
}

// serveFiles serves the files in files at their paths, and a directory as
// a 404 rather than a listing of what is in it.
func serveFiles(files http.FileSystem) http.Handler {
	server := http.FileServer(files)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !isFile(files, r.URL.Path) {
			notFound(w, r)
			return
		}
		server.ServeHTTP(w, r)
	})
}

// notFound answers a file that is not there. cacheHeaders has already
// chosen the header for the path, and under /assets/ that says keep it
// for a year: a 404 kept that long would outlive the deploy that adds
// the file.
func notFound(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	http.NotFound(w, r)
}

// isFile reports whether path names a file (not a directory) in files.
// http.Dir confines the lookup to its root, whatever ".." the path holds.
func isFile(files http.FileSystem, path string) bool {
	f, err := files.Open(path)
	if err != nil {
		return false
	}
	defer func() { _ = f.Close() }()
	info, err := f.Stat()
	return err == nil && !info.IsDir()
}
