// Package web sets up the web routes for the application
package web

import (
	"context"
	"net/http"
	"strconv"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humagin"
	"github.com/gin-gonic/gin"
	"github.com/gottschali/go-juggle/internal/params"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

const (
	apiPrefix  = "/api"
	apiVersion = "v1"
)

// TODO define the handler in their respective files

// TODO just put the endpoints in a top-level struct

// EndpointType represents the HTTP method for an endpoint
type EndpointType string

const (
	tGET  EndpointType = "GET"
	tPOST EndpointType = "POST"
)

// Endpoint represents a single API or web endpoint
type Endpoint struct {
	Type        EndpointType
	Path        string
	Handler     gin.HandlerFunc
	Description string
	IsAPI       bool // true for API endpoints, false for web endpoints
}

// EndpointRegistry holds all the application endpoints
type EndpointRegistry struct {
	Endpoints []Endpoint
}

// TODO maybe we can use a swapper style tool to avoid building this manually

// TODO link to the github repo in the footer, "impressium" or about

// NewEndpointRegistry creates and initializes the endpoint registry
func NewEndpointRegistry() *EndpointRegistry {
	return &EndpointRegistry{
		Endpoints: []Endpoint{
			// Web HTML endpoints
			{tGET, "/", getIndexPageHandler(), "Home page with application overview and tools", false},
			{tGET, "/siteswap/:pattern", getSiteswapPageHandler(),
				"Display detailed information about a siteswap pattern", false},
			{tGET, "/generate", getGeneratePageHandler(), "Siteswap pattern generator form", false},
			{tPOST, "/generate", generateSiteswap, "Generate siteswap patterns based on form parameters", false},
			{tGET, "/diagram", getDiagramPageHandler(), "State diagram generator form", false},
			{tPOST, "/diagram", diagramSiteswap, "Generate state diagrams based on form parameters", false},
			{tGET, "/api/v1", getAPIDocumentationHandler(), "API documentation and endpoint reference", false},

			// API v1 endpoints
			{tPOST, "/generate", generateSiteswap, "Generate siteswap patterns (JSON API)", true},
			{tPOST, "/diagram", diagramSiteswap, "Generate state diagrams (JSON API)", true},
			{tGET, "/info/:pattern", infoSiteswap, "Get detailed information about a siteswap pattern (JSON API)", true},
		},
	}
}

// SetupRouter initializes the Gin router with all routes and handlers
func SetupRouter() *gin.Engine {
	r := gin.Default()
	setupCommonRoutes(r)
	return r
}

// SetupRoutes configures routes for an existing Gin engine (used by cmd/server)
func SetupRoutes(r *gin.Engine) {
	setupCommonRoutes(r)
}

type HealthOutput struct {
	Body struct {
		Status string `json:"status" example:"healthy" doc:"Service status"`
	}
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
		"templates/diagram.html",
		"templates/error.html",
		"templates/api-docs.html",
		"templates/siteswap/info.html",
		"templates/components/range-input.html",
		"templates/components/filters.html",
	)

	// Static file serving
	r.Static("/static", "./static")

	api := humagin.New(r, huma.DefaultConfig("gojuggle-siteswap-api", apiVersion))

	huma.Get(api, "/health", func(ctx context.Context, _ *struct{}) (*HealthOutput, error) {
		resp := &HealthOutput{}
		resp.Body.Status = "healthy"
		return resp, nil
	})

	// Register endpoints from the registry
	registry := NewEndpointRegistry()
	for _, endpoint := range registry.Endpoints {
		if endpoint.IsAPI {
			endpoint.Path = apiPrefix + "/" + apiVersion + endpoint.Path
		}
		switch endpoint.Type {
		case tGET:
			r.GET(endpoint.Path, endpoint.Handler)
		case tPOST:
			r.POST(endpoint.Path, endpoint.Handler)
		}
	}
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

// getHealthHandler returns a handler for health checks
func getHealthHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{
			"status":  "healthy",
			"service": "siteswap",
		})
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

// getAPIDocumentationHandler returns a handler for the API documentation page
func getAPIDocumentationHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		registry := NewEndpointRegistry()

		// Filter only API endpoints
		var apiEndpoints []Endpoint
		for _, endpoint := range registry.Endpoints {
			if endpoint.IsAPI {
				apiEndpoints = append(apiEndpoints, endpoint)
			}
		}

		data := gin.H{
			"title":     "API Documentation",
			"endpoints": apiEndpoints,
		}
		c.HTML(http.StatusOK, "api-docs.html", data)
	}
}

// getDiagramPageHandler returns a handler for the diagram page
func getDiagramPageHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		// Generate default diagram with 3 props and height 5
		siteswapService := service.NewSiteswapService()
		defaultParams := service.DiagramParams{
			Props:  3,
			Height: 5,
		}
		defaultResult, _ := siteswapService.GenerateDiagram(defaultParams)

		data := gin.H{
			"title":          "Generate Diagram",
			"Props":          3,
			"Height":         5,
			"DefaultDiagram": defaultResult.Diagram,
		}
		c.HTML(http.StatusOK, "diagram.html", data)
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

// diagramSiteswap handles POST requests to generate diagrams
func diagramSiteswap(c *gin.Context) {
	var requestParams service.DiagramParams

	// Check if it's a form submission (HTML) or JSON (API)
	contentType := c.GetHeader("Content-Type")
	if strings.Contains(contentType, "application/x-www-form-urlencoded") ||
		strings.Contains(contentType, "multipart/form-data") {
		// Handle form data from HTML page
		requestParams.Props, _ = strconv.Atoi(c.PostForm("props"))
		requestParams.Height, _ = strconv.Atoi(c.PostForm("height"))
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
	result, err := siteswapService.GenerateDiagram(requestParams)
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
		data := gin.H{
			"title":  "Diagram Generated",
			"Props":  requestParams.Props,
			"Height": requestParams.Height,
			"Result": result,
		}
		c.HTML(http.StatusOK, "diagram.html", data)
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
