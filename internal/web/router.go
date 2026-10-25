// Package web sets up the web routes for the application
package web

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humagin"
	"github.com/gin-contrib/gzip"
	"github.com/gin-gonic/gin"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/gottschali/go-juggle/pkg/siteswap"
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

// generateTimeout bounds one /generate request. The generator can search a
// long way without producing anything the filters accept, so the result
// limit alone does not bound the work; this does, and the collector notices
// the expired context and stops.
const generateTimeout = 20 * time.Second

// graphSizeStatus reports a graph the server declined to build, or any
// other parameter problem, as 422. Both are the client asking for something
// it can fix by asking for less, or differently; returning the bare error
// would make huma render them as 500s.
func graphSizeStatus(err error) error {
	return huma.Error422UnprocessableEntity(err.Error())
}

// generateStatus separates a search that ran out of time from a bad
// request, so a client can tell "ask for less" from "ask differently".
func generateStatus(err error) error {
	if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) {
		return huma.Error503ServiceUnavailable(
			"the search did not finish in time; narrow the ranges or lower the limit")
	}
	return huma.Error422UnprocessableEntity(err.Error())
}

// TODO refactor the handlers in their respective files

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

type diagramOutput struct {
	Body service.DiagramResult
}
type generateOutput struct {
	Body service.GenerateResult
}

type infoOutput struct {
	Body siteswap.Siteswap
}

type graphOutput struct {
	Body siteswap.GraphJSON
}

type diagramGridOutput struct {
	Body siteswap.DiagramGrid
}

type diagramPathOutput struct {
	Body siteswap.DiagramPath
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

	sss := service.NewSiteswapService()

	// TODO: there is duplication with the api routes and the web routes
	// maybe we can just proxy to the api with the existing queries

	// API routes with prefix
	huma.Get(api, "/health", func(_ context.Context, _ *struct{}) (*healthOutput, error) {
		resp := &healthOutput{}
		resp.Body.Status = "healthy"
		return resp, nil
	})

	huma.Get(api, "/diagram", func(_ context.Context, input *struct {
		Props  int `query:"props" minimum:"1" maximum:"20" example:"3" doc:"Number of props"`
		Height int `query:"height" minimum:"0" maximum:"20" example:"5" doc:"Maximum height of throws"`
	}) (*diagramOutput, error) {
		resp := &diagramOutput{}
		res, err := sss.MakeDiagramBounded(service.DiagramParams{
			Props:  fmt.Sprintf("%d", input.Props),
			Height: fmt.Sprintf("%d", input.Height),
		})
		if err != nil {
			return nil, graphSizeStatus(err)
		}
		resp.Body = *res
		return resp, nil
	})

	// Structured JSON form of the transition diagram: typed cells (throws,
	// corridors, diagonals) plus state headers, so clients can render it as a
	// table and walk it interactively instead of parsing the ASCII /diagram.
	huma.Get(api, "/diagram/grid", func(_ context.Context, input *struct {
		Props  int `query:"props" minimum:"1" maximum:"20" example:"3" doc:"Number of props"`
		Height int `query:"height" minimum:"0" maximum:"20" example:"5" doc:"Maximum height of throws"`
	}) (*diagramGridOutput, error) {
		res, err := sss.MakeDiagramGridBounded(
			fmt.Sprintf("%d", input.Props),
			fmt.Sprintf("%d", input.Height),
		)
		if err != nil {
			return nil, graphSizeStatus(err)
		}
		return &diagramGridOutput{Body: *res}, nil
	})

	// Cells that a siteswap pattern traces through the transition diagram, used
	// to highlight the pattern. The diagram is sized from the pattern's props.
	huma.Get(api, "/diagram/path/{pattern}", func(_ context.Context, input *struct {
		Pattern string `path:"pattern" maxLength:"256" example:"531" doc:"The siteswap pattern"`
		Height  int    `query:"height" minimum:"1" maximum:"20" example:"5" doc:"Maximum height of throws"`
	}) (*diagramPathOutput, error) {
		res, err := sss.MakeDiagramPathBounded(input.Pattern, fmt.Sprintf("%d", input.Height))
		if err != nil {
			return nil, graphSizeStatus(err)
		}
		return &diagramPathOutput{Body: *res}, nil
	})

	huma.Get(api, "/generate", func(ctx context.Context, input *struct {
		Props          int    `query:"props" minimum:"1" maximum:"20" example:"3" doc:"Number of props"`
		Height         string `query:"height" doc:"Height range"`
		Period         string `query:"period" doc:"Period range"`
		Multiplex      string `query:"multiplex" doc:"Multiplex number"`
		ExcludeHeights string `query:"exclude_heights" example:"1,2" doc:"Comma-separated list of heights to exclude"`
		MustHeights    string `query:"must_heights" example:"5,7" doc:"Comma-separated list of heights that must each appear (repeats mean required counts)"`
		Filter         string `query:"filter" example:"prime=only,single_orbit=only" doc:"Filter spec: comma-separated criteria=type pairs. Criteria: prime, excited, single_orbit. Types: include, exclude, only."`
		Sorters        string `query:"sorters" example:"props=asc,excited=asc,notation=asc" doc:"Sorting specification"`
		Limit          int    `query:"limit" minimum:"1" maximum:"100000" default:"10000" example:"1000" doc:"Stop after this many siteswaps; the response is then marked truncated"`
	}) (*generateOutput, error) {
		ctx, cancel := context.WithTimeout(ctx, generateTimeout)
		defer cancel()

		resp := &generateOutput{}
		res, err := sss.GeneratePatternsBounded(ctx, service.GenerateParams{
			Props:          fmt.Sprintf("%d", input.Props),
			Height:         input.Height,
			Period:         input.Period,
			Multiplex:      input.Multiplex,
			ExcludeHeights: input.ExcludeHeights,
			MustHeights:    input.MustHeights,
			Filters:        input.Filter,
			Sorters:        input.Sorters,
			Limit:          input.Limit,
		})
		if err != nil {
			return nil, generateStatus(err)
		}
		resp.Body = *res
		return resp, nil
	})

	huma.Get(api, "/info/{pattern}", func(_ context.Context, input *struct {
		Pattern string `path:"pattern" maxLength:"256" example:"7441" doc:"The siteswap pattern to analyze"`
	}) (*infoOutput, error) {
		resp := &infoOutput{}
		resp.Body = *sss.GetSiteswapInfo(input.Pattern)
		return resp, nil
	})

	// Structured JSON representation of the full state graph. Returns nodes
	// (states) and labeled edges (transitions) so clients can render the graph
	// interactively instead of consuming the pre-rendered SVG from /graph/svg.
	huma.Get(api, "/graph", func(_ context.Context, input *struct {
		Props     int `query:"props" minimum:"1" maximum:"20" example:"3" doc:"Number of props"`
		Height    int `query:"height" minimum:"0" maximum:"20" example:"5" doc:"Maximum height of throws"`
		Multiplex int `query:"multiplex" minimum:"1" maximum:"10" default:"1" example:"1" doc:"Multiplex number"`
	}) (*graphOutput, error) {
		res, err := sss.MakeGraphJSONBounded(
			fmt.Sprintf("%d", input.Props),
			fmt.Sprintf("%d", input.Height),
			fmt.Sprintf("%d", input.Multiplex),
		)
		if err != nil {
			return nil, graphSizeStatus(err)
		}
		return &graphOutput{Body: *res}, nil
	})

	// Structured JSON representation of the state graph for a specific pattern.
	huma.Get(api, "/graph/{pattern}", func(_ context.Context, input *struct {
		Pattern  string `path:"pattern" maxLength:"256" example:"531" doc:"The siteswap pattern"`
		Compress bool   `query:"compress" example:"false" doc:"Merge parallel edges between the same pair of states"`
	}) (*graphOutput, error) {
		res, err := sss.MakeGraphForPatternJSON(input.Pattern, input.Compress)
		if err != nil {
			return nil, err
		}
		return &graphOutput{Body: *res}, nil
	})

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

	r.GET(apiPrefix+"/"+apiVersion+"/graph/svg", func(c *gin.Context) {
		ctx, cancel := context.WithTimeout(c.Request.Context(), 10*time.Second)
		defer cancel()

		svg, err := sss.MakeGraphSVG(
			ctx,
			"",
			c.DefaultQuery("props", "3"),
			c.DefaultQuery("height", "5"),
			c.DefaultQuery("multiplex", "1"),
			false,
		)
		if err != nil {
			c.JSON(422, gin.H{"error": err.Error()})
			return
		}
		c.Header("Content-Type", "image/svg+xml")
		c.String(200, svg)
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
