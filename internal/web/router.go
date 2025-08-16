// Package web sets up the web routes for the application
package web

import (
	"context"
	"fmt"
	"net/http"
	"strings"

	"github.com/a-h/templ"
	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humagin"
	"github.com/gin-gonic/gin"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/gottschali/go-juggle/internal/templates"
)

const (
	apiPrefix  = "/api"
	apiVersion = "v1"
)

// TODO define the handler in their respective files

// Endpoint represents a single API or web endpoint
type Endpoint struct {
	Path        string
	Handler     gin.HandlerFunc
	Description string
}

// TODO link to the github repo in the footer, "impressium" or about

// SetupRoutes configures routes for an existing Gin engine (used by cmd/server)
func SetupRoutes(r *gin.Engine) {
	setupCommonRoutes(r)
}

type HealthOutput struct {
	Body struct {
		Status string `json:"status" example:"healthy" doc:"Service status"`
	}
}

type DiagramOutput struct {
	Body service.DiagramResult
}
type GenerateOutput struct {
	Body service.GenerateResult
}

type InfoOutput struct {
	Body service.InfoResult
}

// setupCommonRoutes contains the common route setup logic used by both SetupRouter and SetupRoutes
func setupCommonRoutes(r *gin.Engine) {
	// Load HTML templates
	// TODO use common css stuff
	r.LoadHTMLFiles(
		"templates/base.html",
		"templates/header.html",
		"templates/nav.html",
		"templates/footer.html",
		"templates/error.html",
		"templates/siteswap/info.html",
		"templates/components/range-input.html",
		"templates/components/filters.html",
	)

	// Static file serving
	r.Static("/static", "./static")

	apiGroup := r.Group(apiPrefix + "/" + apiVersion)

	// Set up Huma API
	cfg := huma.DefaultConfig("gojuggle-siteswap-api", apiVersion)
	cfg.Servers = []*huma.Server{
		{
			URL: apiPrefix + "/" + apiVersion,
		},
	}
	api := humagin.NewWithGroup(r, apiGroup, cfg)

	sss := service.NewSiteswapService()

	// API routes with prefix
	huma.Get(api, "/health", func(ctx context.Context, _ *struct{}) (*HealthOutput, error) {
		resp := &HealthOutput{}
		resp.Body.Status = "healthy"
		return resp, nil
	})

	huma.Get(api, "/diagram", func(ctx context.Context, input *struct {
		Props  int `query:"props" minimum:"1" maximum:"20" example:"3" doc:"Number of props to generate patterns for"`
		Height int `query:"height" minimum:"0" maximum:"20" example:"5" doc:"Maximum height of throws"`
	}) (*DiagramOutput, error) {
		resp := &DiagramOutput{}
		res, err := sss.GenerateDiagram(service.DiagramParams{
			Props:  fmt.Sprintf("%d", input.Props),
			Height: fmt.Sprintf("%d", input.Height),
		})
		if err != nil {
			return nil, err
		}
		resp.Body = *res
		return resp, nil
	})

	huma.Get(api, "/info/{pattern}", func(ctx context.Context, input *struct {
		Pattern string `path:"pattern" example:"7441" doc:"The siteswap pattern to analyze"`
	}) (*InfoOutput, error) {
		resp := &InfoOutput{}
		resp.Body = *sss.GetSiteswapInfo(input.Pattern)
		return resp, nil
	})

	// Register web HTML endpoints directly
	r.GET("/siteswap/:pattern", getSiteswapPageHandler())
	r.GET("/", func(c *gin.Context) {
		// TODO: define the cards here and loop over them?
		component := templates.Index()
		templ.Handler(component).ServeHTTP(c.Writer, c.Request)
	})

	// Example: using a templ handler as a Gin handler
	r.GET("/templ-example", func(c *gin.Context) {
		name := c.Query("name")
		if name == "" {
			name = "World"
		}
		component := templates.Hello(name)
		templ.Handler(component).ServeHTTP(c.Writer, c.Request)
	})

	r.GET("/diagram", func(c *gin.Context) {
		props := c.Query("props")
		if props == "" {
			props = "3" // default
		}
		height := c.Query("height")
		if height == "" {
			height = "5" // default
		}
		res, err := sss.GenerateDiagram(service.DiagramParams{
			Props:  props,
			Height: height,
		})
		// Example component usage
		component := templates.Diagram(res, props, height, err)
		templ.Handler(component).ServeHTTP(c.Writer, c.Request)
	})

	r.GET("/generate", func(c *gin.Context) {
		// it would be nice if the form would directly give use the range format
		// then it would be reflected directly in the URL
		// This applies for period, height, and filters

		// Set defaults
		props := c.Query("props")
		if props == "" {
			props = "3"
		}
		minHeight := c.Query("height_low")
		maxHeight := c.Query("height_high")
		minPeriod := c.Query("period_low")
		maxPeriod := c.Query("period_high")
		excludeHeights := c.Query("exclude_heights")
		primeFilter := c.Query("prime_filter")
		if primeFilter == "" {
			primeFilter = string(service.FilterOnly)
		}
		excitedFilter := c.Query("excited_filter")
		if excitedFilter == "" {
			excitedFilter = string(service.FilterInclude)
		}

		res, err := sss.GeneratePatterns(service.GenerateParams{
			Props:          props,
			Period:         fmt.Sprintf("%s-%s", minPeriod, maxPeriod),
			Height:         fmt.Sprintf("%s-%s", minHeight, maxHeight),
			ExcludeHeights: excludeHeights,
			Filters: strings.Join([]string{
				fmt.Sprintf("prime=%s", primeFilter),
				fmt.Sprintf("excited=%s", excitedFilter),
			}, ","),
		})
		// Example component usage
		component := templates.Generate(res, props, minHeight, maxHeight, minPeriod, maxPeriod, excludeHeights, primeFilter, excitedFilter, err)
		templ.Handler(component).ServeHTTP(c.Writer, c.Request)
	})
}

// getSiteswapPageHandler returns a handler for displaying siteswap information as HTML
func getSiteswapPageHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		pattern := c.Param("pattern")
		if pattern == "" {
			c.HTML(http.StatusBadRequest, "error.html", gin.H{
				"title": "Error",
				"error": "Pattern is required",
			})
			return
		}

		siteswapService := service.NewSiteswapService()
		result := siteswapService.GetSiteswapInfo(pattern)

		data := gin.H{
			"title":     "Siteswap Info - " + pattern,
			"Pattern":   result.Pattern,
			"Valid":     result.Valid,
			"Error":     result.Error,
			"Props":     result.Props,
			"Jugglers":  result.Jugglers,
			"Period":    result.Period,
			"MaxHeight": result.MaxHeight,
			"IsPrime":   result.IsPrime,
			"IsExcited": result.IsExcited,
			"States":    result.States,
		}
		c.HTML(http.StatusOK, "info.html", data)
	}
}

// infoSiteswap handles GET requests for siteswap information
func infoSiteswap(c *gin.Context) {
	pattern := c.Param("pattern")
	if pattern == "" {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Pattern is required",
		})
		return
	}

	siteswapService := service.NewSiteswapService()
	result := siteswapService.GetSiteswapInfo(pattern)

	c.JSON(http.StatusOK, result)
}
