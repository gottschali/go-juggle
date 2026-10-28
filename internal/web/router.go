// Package web sets up the web routes for the application
package web

import (
	"context"
	"fmt"
	"net/http"
	"path/filepath"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humagin"
	"github.com/gin-contrib/gzip"
	"github.com/gin-gonic/gin"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
)

const (
	apiPrefix    = "/api"
	apiVersion   = "v1"
	manifestPath = "/manifest.webmanifest"
)

// appFiles is the built frontend. Every file in it is served at its own
// path (the hashed bundles, the wasm module, the PWA files, whatever
// apps/web/public holds), so a new folder there needs no route here.
var appFiles http.FileSystem = http.Dir("./static/app")

// Deps bundles the optional, DB-backed dependencies SetupRoutes needs.
// Queries is nil when no DATABASE_URL is configured, in which case the
// DB-backed route groups (auth, tricks, tags, lists, ...) are not
// registered at all — the siteswap-only endpoints work standalone.
type Deps struct {
	Queries *dbgen.Queries
	// DB starts the transactions a few operations need (moving a list
	// item, forking a trick). The pool behind Queries.
	DB service.TxBeginner
}

// SetupRoutes configures routes for an existing Gin engine (used by cmd/server)
func SetupRoutes(r *gin.Engine, deps Deps) {
	setupCommonRoutes(r, deps)
}

type healthOutput struct {
	Body struct {
		Status string `json:"status" example:"healthy" doc:"Service status"`
	}
}

// setupCommonRoutes contains the common route setup logic used by both SetupRouter and SetupRoutes
func setupCommonRoutes(r *gin.Engine, deps Deps) {
	// Compress responses (most importantly the ~3.8 MB WASM artifact and the
	// JS bundles). Images are already compressed, so skip them.
	r.Use(gzip.Gzip(gzip.DefaultCompression,
		gzip.WithExcludedExtensions([]string{".png", ".jpg", ".jpeg", ".gif", ".webp"})))
	r.Use(securityHeaders, cacheHeaders)

	// The repository's own static files. The built app's are served by
	// NoRoute below, each at the path the build put it (so the service
	// worker and the PWA icons sit at the root, where they must).
	r.Static("/static", "./static")
	r.StaticFile("/favicon.svg", "./static/logo01.svg")
	r.GET(manifestPath, func(c *gin.Context) {
		// Set explicitly: .webmanifest is not in Go's built-in MIME table.
		c.Header("Content-Type", "application/manifest+json")
		c.File("./static/app" + manifestPath)
	})

	apiGroup := r.Group(apiPrefix + "/" + apiVersion)

	// Keep internal failures (database errors and the like) out of the
	// responses they would otherwise describe themselves in.
	hideServerErrorDetails()

	// Set up Huma API
	cfg := huma.DefaultConfig("gojuggle-siteswap-api", apiVersion)
	cfg.Servers = []*huma.Server{
		{
			URL: apiPrefix + "/" + apiVersion,
		},
	}
	api := humagin.NewWithGroup(r, apiGroup, cfg)

	// API routes with prefix
	huma.Get(api, "/health", func(_ context.Context, _ *struct{}) (*healthOutput, error) {
		resp := &healthOutput{}
		resp.Body.Status = "healthy"
		return resp, nil
	})

	registerSiteswapRoutes(api)

	// DB-backed route groups (auth, tricks, tags, lists, ...) only make
	// sense with a database configured.
	if deps.Queries != nil {
		auth := service.NewAuthService(deps.Queries)
		registerAuthRoutes(api, auth, service.NewSettingsService(deps.Queries))
		registerTrickRoutes(api, deps, auth)
		registerListRoutes(api, deps, auth)
		registerTagRoutes(api, deps, auth)
		registerPracticeRoutes(api, deps, auth)
		registerPlanRoutes(api, deps, auth)
		registerReviewRoutes(api, deps, auth)
		registerTemplateRoutes(api, deps, auth)
		registerGoalRoutes(api, deps, auth)
		registerStatsRoutes(api, deps, auth)
		registerRateRoutes(api, deps, auth)
		registerSettingsRoutes(api, deps, auth)
		registerImportRoutes(api, deps, auth)
		registerAdminRoutes(api, deps, auth)
		registerTriviaRoutes(api, deps, auth)
		registerFeedbackRoutes(api, deps, auth)
	}

	// Register web HTML endpoints directly
	r.GET("/", func(c *gin.Context) {
		if !serveReactIndex(c) {
			c.Status(404)
		}
	})

	r.GET(apiPrefix+"/"+apiVersion, func(c *gin.Context) {
		c.Redirect(302, fmt.Sprintf("%s/%s/docs", apiPrefix, apiVersion))
	})

	r.NoRoute(serveApp(appFiles))
}

// serveApp answers whatever no route did: a file of the built app at its
// path, else the SPA's index.html for the client-side routes. A missing
// API route or file (anything with an extension, or under /static) is a
// 404 rather than the index, so a stale asset URL fails visibly.
func serveApp(files http.FileSystem) gin.HandlerFunc {
	return func(c *gin.Context) {
		path := c.Request.URL.Path
		if strings.HasPrefix(path, apiPrefix) {
			c.Status(http.StatusNotFound)
			return
		}
		if isAppFile(files, path) {
			c.FileFromFS(path, files)
			return
		}
		if filepath.Ext(path) != "" || strings.HasPrefix(path, "/static/") {
			c.Status(http.StatusNotFound)
			return
		}
		if !serveIndex(c, files) {
			c.Status(http.StatusNotFound)
		}
	}
}

// isAppFile reports whether path names a file (not a directory) in files.
// http.Dir confines the lookup to its root, whatever ".." the path holds.
func isAppFile(files http.FileSystem, path string) bool {
	f, err := files.Open(path)
	if err != nil {
		return false
	}
	defer func() { _ = f.Close() }()
	info, err := f.Stat()
	return err == nil && !info.IsDir()
}

func serveReactIndex(c *gin.Context) bool {
	return serveIndex(c, appFiles)
}

// serveIndex answers with the SPA's index.html, if the app is built.
func serveIndex(c *gin.Context, files http.FileSystem) bool {
	if !isAppFile(files, "/index.html") {
		return false
	}
	// The directory, not /index.html: http.FileServer redirects that to "/".
	c.FileFromFS("/", files)
	return true
}
