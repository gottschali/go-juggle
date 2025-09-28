// Package web sets up the web routes for the application
package web

import (
	"context"
	"fmt"
	"strings"

	"github.com/a-h/templ"
	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humagin"
	"github.com/gin-gonic/gin"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/gottschali/go-juggle/internal/templates"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

const (
	apiPrefix  = "/api"
	apiVersion = "v1"
)

// TODO refactor the handlers in their respective files

// SetupRoutes configures routes for an existing Gin engine (used by cmd/server)
func SetupRoutes(r *gin.Engine) {
	setupCommonRoutes(r)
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

// setupCommonRoutes contains the common route setup logic used by both SetupRouter and SetupRoutes
func setupCommonRoutes(r *gin.Engine) {
	// Static file serving
	r.Static("/static", "./static")
	r.StaticFile("/favicon.svg", "./static/logo01.svg")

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
		res, err := sss.MakeDiagram(service.DiagramParams{
			Props:  fmt.Sprintf("%d", input.Props),
			Height: fmt.Sprintf("%d", input.Height),
		})
		if err != nil {
			return nil, err
		}
		resp.Body = *res
		return resp, nil
	})

	huma.Get(api, "/generate", func(_ context.Context, input *struct {
		Props          int    `query:"props" minimum:"1" maximum:"20" example:"3" doc:"Number of props"`
		Height         string `query:"height" doc:"Height range"`
		Period         string `query:"period" doc:"Period range"`
		ExcludeHeights string `query:"exclude_heights" example:"1,2" doc:"Comma-separated list of heights to exclude"`
		Filter         string `query:"filter" example:"only" doc:"Prime filter setting"`
	}) (*generateOutput, error) {
		resp := &generateOutput{}
		res, err := sss.GeneratePatterns(service.GenerateParams{
			Props:          fmt.Sprintf("%d", input.Props),
			Height:         input.Height,
			Period:         input.Period,
			ExcludeHeights: input.ExcludeHeights,
			Filters:        input.Filter,
		})
		if err != nil {
			return nil, err
		}
		resp.Body = *res
		return resp, nil
	})

	huma.Get(api, "/info/{pattern}", func(_ context.Context, input *struct {
		Pattern string `path:"pattern" example:"7441" doc:"The siteswap pattern to analyze"`
	}) (*infoOutput, error) {
		resp := &infoOutput{}
		resp.Body = *sss.GetSiteswapInfo(input.Pattern)
		return resp, nil
	})

	// Register web HTML endpoints directly
	r.GET("/", func(c *gin.Context) {
		// TODO: define the cards here and loop over them?
		component := templates.Index()
		templ.Handler(component).ServeHTTP(c.Writer, c.Request)
	})

	r.GET(apiPrefix+"/"+apiVersion, func(c *gin.Context) {
		c.Redirect(302, fmt.Sprintf("%s/%s/docs", apiPrefix, apiVersion))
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

	r.GET("/siteswap/:pattern", func(c *gin.Context) {
		pattern := c.Param("pattern")
		if pattern == "" {
			pattern = "531"
		}
		component := templates.SiteswapInfo(pattern)
		templ.Handler(component).ServeHTTP(c.Writer, c.Request)
	})

	// Partial endpoint for htmx updates
	r.GET("/siteswap/:pattern/partial", func(c *gin.Context) {
		pattern := c.Param("pattern")
		if pattern == "" {
			pattern = "531"
		}
		res := sss.GetSiteswapInfo(pattern)
		component := templates.SiteswapInfoContent(res)

		c.Header("HX-Push-Url", fmt.Sprintf("/siteswap/%s", pattern))

		templ.Handler(component).ServeHTTP(c.Writer, c.Request)
	})

	// Search endpoint for reactive input
	r.GET("/siteswap/search", func(c *gin.Context) {
		pattern := c.Query("pattern")
		if pattern == "" {
			pattern = "531"
		}
		res := sss.GetSiteswapInfo(pattern)
		component := templates.SiteswapInfoContent(res)

		// Update URL in browser using htmx
		c.Header("HX-Push-Url", fmt.Sprintf("/siteswap/%s", pattern))

		templ.Handler(component).ServeHTTP(c.Writer, c.Request)
	})

	r.GET("/diagram", func(c *gin.Context) {
		props := c.Query("props")
		if props == "" {
			props = "3"
		}
		height := c.Query("height")
		if height == "" {
			height = "5"
		}
		component := templates.Diagram(props, height)
		templ.Handler(component).ServeHTTP(c.Writer, c.Request)
	})

	r.GET("/graph/svg", func(c *gin.Context) {
		props := c.DefaultQuery("props", "3")
		height := c.DefaultQuery("height", "5")
		svg, err := sss.MakeGraphSVG("", props, height, false)
		if err != nil {
			c.JSON(500, gin.H{"error": err.Error()})
			return
		}
		c.Header("Content-Type", "image/svg+xml")
		c.String(200, svg)
	})
	r.GET("/graph/svg/:pattern", func(c *gin.Context) {
		pattern := c.Param("pattern")
		compress := c.DefaultQuery("compress", "")
		svg, err := sss.MakeGraphSVG(pattern, "", "", compress != "")
		if err != nil {
			c.JSON(500, gin.H{"error": err.Error()})
			return
		}
		c.Header("Content-Type", "image/svg+xml")
		c.String(200, svg)
	})

	r.GET("/graph/text", func(c *gin.Context) {
		props := c.DefaultQuery("props", "3")
		height := c.DefaultQuery("height", "5")
		res, err := sss.MakeDiagram(service.DiagramParams{
			Props:  props,
			Height: height,
		})
		if err != nil {
			c.JSON(500, gin.H{"error": err.Error()})
			return
		}
		c.Header("Content-Type", "text/plain")
		c.String(200, res.Diagram)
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
		if minHeight == "" && maxHeight == "" {
			maxHeight = "5"
		}
		minPeriod := c.Query("period_low")
		maxPeriod := c.Query("period_high")
		if minPeriod == "" && maxPeriod == "" {
			minPeriod = "3"
			maxPeriod = "5"
		}
		excludeHeights := c.Query("exclude_heights")
		primeFilter := c.Query("prime_filter")
		if primeFilter == "" {
			primeFilter = string(service.FilterOnly)
		}
		excitedFilter := c.Query("excited_filter")
		if excitedFilter == "" {
			excitedFilter = string(service.FilterInclude)
		}
		sortConfig := c.Query("sort")
		if sortConfig == "" {
			sortConfig = "notation=ASC"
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
			Sorters: sortConfig,
		})
		// Example component usage
		component := templates.Generate(
			res, props, minHeight, maxHeight, minPeriod, maxPeriod, excludeHeights,
			primeFilter, excitedFilter, sortConfig, err,
		)
		templ.Handler(component).ServeHTTP(c.Writer, c.Request)
	})
}
