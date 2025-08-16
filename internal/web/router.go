// Package web sets up the web routes for the application
package web

import (
	"context"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/a-h/templ"
	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humagin"
	"github.com/gin-gonic/gin"
	"github.com/gottschali/go-juggle/internal/params"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/gottschali/go-juggle/internal/templates"
	"github.com/gottschali/go-juggle/pkg/siteswap"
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
		"templates/index.html",
		"templates/generator.html",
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
	cfg.OpenAPI.Servers = []*huma.Server{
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

	// TODO: remove the post handlers below

	// Should rather be GET
	huma.Get(api, "/generate", func(ctx context.Context, _ *struct {
	}) (*GenerateOutput, error) {
		resp := &GenerateOutput{}
		res, err := sss.GeneratePatterns(service.GenerateParams{
			Props: 3,
			// TODO: get the query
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
	r.GET("/", getIndexPageHandler())
	r.GET("/siteswap/:pattern", getSiteswapPageHandler())
	r.GET("/generate", getGeneratePageHandler())
	r.POST("/generate", generateSiteswap)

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
		height := c.Query("height")
		res, err := sss.GenerateDiagram(service.DiagramParams{
			Props:  props,
			Height: height,
		})
		// Example component usage
		component := templates.Diagram(res, props, height, err)
		templ.Handler(component).ServeHTTP(c.Writer, c.Request)
	})
	// r.POST("/diagram", diagramSiteswap)
}

// getIndexPageHandler returns a handler for the index/home page
func getIndexPageHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		data := gin.H{
			"title": "Go Juggle - Siteswap Analysis Tools",
		}
		c.HTML(http.StatusOK, "index.html", data)
	}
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

// getGeneratePageHandler returns a handler for the generate page
func getGeneratePageHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		data := gin.H{
			"title":         "Generate Siteswaps",
			"Props":         3,
			"MinPeriod":     1,
			"MaxPeriod":     3,
			"MinHeight":     0,
			"MaxHeight":     5,
			"PrimeFilter":   service.FilterInclude,
			"ExcitedFilter": service.FilterInclude,
		}
		c.HTML(http.StatusOK, "generator.html", data)
	}
}

// generateSiteswap handles POST requests to generate siteswaps
func generateSiteswap(c *gin.Context) {
	var requestParams service.GenerateParams

	// Check if it's a form submission (HTML) or JSON (API)
	contentType := c.GetHeader("Content-Type")
	if strings.Contains(contentType, "application/x-www-form-urlencoded") ||
		strings.Contains(contentType, "multipart/form-data") {
		// Handle form data from HTML page
		convertGeneratorFormToAPI(c, &requestParams)
	} else {
		// Handle JSON data from API calls
		if err := c.ShouldBindJSON(&requestParams); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{
				"error":   "Invalid request format",
				"details": err.Error(),
			})
			return
		}
	}

	siteswapService := service.NewSiteswapService()
	result, err := siteswapService.GeneratePatterns(requestParams)
	if err != nil {
		if strings.Contains(contentType, "application/x-www-form-urlencoded") ||
			strings.Contains(contentType, "multipart/form-data") {
			// Return HTML error page
			c.HTML(http.StatusBadRequest, "error.html", gin.H{
				"title": "Error",
				"error": err.Error(),
			})
		} else {
			// Return JSON error
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})
		}
		return
	}

	if strings.Contains(contentType, "application/x-www-form-urlencoded") ||
		strings.Contains(contentType, "multipart/form-data") {
		// Return HTML page with results
		primeFilter := c.PostForm("prime_filter")
		if primeFilter == "" {
			primeFilter = string(service.FilterInclude)
		}
		excitedFilter := c.PostForm("excited_filter")
		if excitedFilter == "" {
			excitedFilter = string(service.FilterInclude)
		}

		data := gin.H{
			"title":          "Generated Siteswaps",
			"Props":          requestParams.Props,
			"MinPeriod":      requestParams.MinPeriod,
			"MaxPeriod":      requestParams.MaxPeriod,
			"MinHeight":      int(requestParams.MinHeight),
			"MaxHeight":      int(requestParams.MaxHeight),
			"ExcludeHeights": c.PostForm("exclude_heights"),
			"PrimeFilter":    primeFilter,
			"ExcitedFilter":  excitedFilter,
			"Result":         result,
			"HasQuery":       true,
		}
		c.HTML(http.StatusOK, "generator.html", data)
	} else {
		// Return JSON response
		c.JSON(http.StatusOK, result)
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

// convertGeneratorFormToAPI converts HTML form data to API parameters
func convertGeneratorFormToAPI(c *gin.Context, generateParams *service.GenerateParams) {
	// Basic form fields
	generateParams.Props, _ = strconv.Atoi(c.PostForm("props"))

	// Handle period range
	if periodRange := c.PostForm("period_range"); periodRange != "" {
		minPeriod, maxPeriod, err := params.ParseRange(periodRange)
		if err == nil {
			generateParams.MinPeriod = minPeriod
			generateParams.MaxPeriod = maxPeriod
		}
	}

	// Handle height range
	if heightRange := c.PostForm("height_range"); heightRange != "" {
		minHeight, maxHeight, err := params.ParseRange(heightRange)
		if err == nil {
			if minHeight >= 0 {
				generateParams.MinHeight = siteswap.Height(minHeight)
			}
			if maxHeight >= 0 {
				generateParams.MaxHeight = siteswap.Height(maxHeight)
			}
		}
	}

	// Handle exclude heights
	if excludeHeights := c.PostForm("exclude_heights"); excludeHeights != "" {
		excludeList, err := params.ParseHeightList(excludeHeights)
		if err == nil {
			generateParams.ExcludeHeights = excludeList
		}
	}

	// Handle filters - get individual filter values
	var filterPairs []string

	// Handle prime filter (default to FilterInclude if empty)
	primeFilter := c.PostForm("prime_filter")
	if primeFilter == "" {
		primeFilter = string(service.FilterInclude)
	}
	filterPairs = append(filterPairs, "prime="+primeFilter)

	// Handle excited filter (default to FilterInclude if empty)
	excitedFilter := c.PostForm("excited_filter")
	if excitedFilter == "" {
		excitedFilter = string(service.FilterInclude)
	}
	filterPairs = append(filterPairs, "excited="+excitedFilter)

	if len(filterPairs) > 0 {
		filterStr := strings.Join(filterPairs, ",")
		filterSpecs, err := params.ParseFilter(filterStr)
		if err == nil {
			generateParams.Filters = filterSpecs
		}
	}
}
