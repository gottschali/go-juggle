// Package web sets up the web routes for the application
package web

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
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

type graphOutput struct {
	Body siteswap.GraphJSON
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
		Multiplex      string `query:"multiplex" doc:"Multiplex number"`
		ExcludeHeights string `query:"exclude_heights" example:"1,2" doc:"Comma-separated list of heights to exclude"`
		Filter         string `query:"filter" example:"only" doc:"Prime filter setting"`
	}) (*generateOutput, error) {
		resp := &generateOutput{}
		res, err := sss.GeneratePatterns(service.GenerateParams{
			Props:          fmt.Sprintf("%d", input.Props),
			Height:         input.Height,
			Period:         input.Period,
			Multiplex:      input.Multiplex,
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

	// Structured JSON representation of the full state graph. Returns nodes
	// (states) and labeled edges (transitions) so clients can render the graph
	// interactively instead of consuming the pre-rendered SVG from /graph/svg.
	huma.Get(api, "/graph", func(_ context.Context, input *struct {
		Props     int `query:"props" minimum:"1" maximum:"20" example:"3" doc:"Number of props"`
		Height    int `query:"height" minimum:"0" maximum:"20" example:"5" doc:"Maximum height of throws"`
		Multiplex int `query:"multiplex" minimum:"1" maximum:"10" default:"1" example:"1" doc:"Multiplex number"`
	}) (*graphOutput, error) {
		res, err := sss.MakeGraphJSON(
			fmt.Sprintf("%d", input.Props),
			fmt.Sprintf("%d", input.Height),
			fmt.Sprintf("%d", input.Multiplex),
		)
		if err != nil {
			return nil, err
		}
		return &graphOutput{Body: *res}, nil
	})

	// Structured JSON representation of the state graph for a specific pattern.
	huma.Get(api, "/graph/{pattern}", func(_ context.Context, input *struct {
		Pattern  string `path:"pattern" example:"531" doc:"The siteswap pattern"`
		Compress bool   `query:"compress" example:"false" doc:"Merge parallel edges between the same pair of states"`
	}) (*graphOutput, error) {
		res, err := sss.MakeGraphForPatternJSON(input.Pattern, input.Compress)
		if err != nil {
			return nil, err
		}
		return &graphOutput{Body: *res}, nil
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
		multiplex := c.Query("multiplex")
		if multiplex == "" {
			multiplex = "1"
		}
		component := templates.Diagram(props, height, multiplex)
		templ.Handler(component).ServeHTTP(c.Writer, c.Request)
	})

	r.GET("/graph/svg", func(c *gin.Context) {
		props := c.DefaultQuery("props", "3")
		height := c.DefaultQuery("height", "5")
		multiplex := c.DefaultQuery("multiplex", "1")
		svg, err := sss.MakeGraphSVG("", props, height, multiplex, false)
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
		multiplex := c.DefaultQuery("multiplex", "1")
		svg, err := sss.MakeGraphSVG(pattern, "", "", multiplex, compress != "")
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

	// Form data structure for form-encoded requests
	type GenerateFormData struct {
		Props          string `form:"props" json:"props"`
		Multiplex      string `form:"multiplex" json:"multiplex"`
		HeightLow      string `form:"height_low" json:"height_low"`
		HeightHigh     string `form:"height_high" json:"height_high"`
		PeriodLow      string `form:"period_low" json:"period_low"`
		PeriodHigh     string `form:"period_high" json:"period_high"`
		ExcludeHeights string `form:"exclude_heights" json:"exclude_heights"`
		PrimeFilter    string `form:"prime_filter" json:"prime_filter"`
		ExcitedFilter  string `form:"excited_filter" json:"excited_filter"`
		Sort           string `form:"sort" json:"sort"`       // JSON string of sort array
		SortSpec       string `form:"sorters" json:"sorters"` // comma-separated sort specification
	}

	// Helper function to generate patterns from form data
	generateFromFormData := func(formData GenerateFormData) (*service.GenerateResult, error) {
		// Generate patterns
		sortSpec := ""
		if formData.SortSpec != "" {
			sortSpec = formData.SortSpec
		} else if formData.Sort != "" {
			// Parse JSON sort string
			var sortArray []struct {
				Kind string `json:"kind"`
				Asc  bool   `json:"asc"`
			}
			if err := json.Unmarshal([]byte(formData.Sort), &sortArray); err == nil {
				for i, s := range sortArray {
					if i > 0 {
						sortSpec += ","
					}
					order := "asc"
					if !s.Asc {
						order = "desc"
					}
					sortSpec += fmt.Sprintf("%s=%s", s.Kind, order)
				}
			}
		}
		return sss.GeneratePatterns(service.GenerateParams{
			Props:          formData.Props,
			Multiplex:      formData.Multiplex,
			Period:         fmt.Sprintf("%s-%s", formData.PeriodLow, formData.PeriodHigh),
			Height:         fmt.Sprintf("%s-%s", formData.HeightLow, formData.HeightHigh),
			ExcludeHeights: formData.ExcludeHeights,
			Filters: strings.Join([]string{
				fmt.Sprintf("prime=%s", formData.PrimeFilter),
				fmt.Sprintf("excited=%s", formData.ExcitedFilter),
			}, ","),
			Sorters: sortSpec,
		})
	}

	r.GET("/generate", func(c *gin.Context) {
		// Parse query parameters for initial page load
		formData := GenerateFormData{
			Props:          c.DefaultQuery("props", "3"),
			HeightLow:      c.Query("height_low"),
			Multiplex:      c.DefaultQuery("multiplex", "1"),
			HeightHigh:     c.DefaultQuery("height_high", "5"),
			PeriodLow:      c.DefaultQuery("period_low", "3"),
			PeriodHigh:     c.DefaultQuery("period_high", "5"),
			ExcludeHeights: c.Query("exclude_heights"),
			PrimeFilter:    c.DefaultQuery("prime_filter", string(service.FilterOnly)),
			ExcitedFilter:  c.DefaultQuery("excited_filter", string(service.FilterInclude)),
			SortSpec:       "props=asc,excited=asc,notation=asc",
		}
		res, err := generateFromFormData(formData)
		component := templates.Generate(res, err)
		templ.Handler(component).ServeHTTP(c.Writer, c.Request)
	})

	// Partial endpoint for HTMX form requests
	r.POST("/generate/partial", func(c *gin.Context) {
		var formData GenerateFormData

		if err := c.ShouldBind(&formData); err != nil {
			c.JSON(400, gin.H{"error": "Invalid form data"})
			log.Println("Error parsing form data:", err)
			return
		}

		res, err := generateFromFormData(formData)

		// Render only results partial
		component := templates.GenerateResults(res, err)
		templ.Handler(component).ServeHTTP(c.Writer, c.Request)
	})
}
