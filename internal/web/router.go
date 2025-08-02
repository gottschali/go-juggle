// Package web sets up the web routes for the application.
// Defines the endpoints and their handlers using Gin framework.
package web

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/gottschali/go-juggle/internal/params"
	"github.com/gottschali/go-juggle/internal/service"
)

const (
	apiPrefix  = "/api"
	apiVersion = "v1"
)

// SetupRoutes initializes the router with the application's routes.
func SetupRoutes(router *gin.Engine) {
	siteswapService := service.NewSiteswapService()

	// Define your routes here
	base := router.Group(apiPrefix + "/" + apiVersion)
	base.GET("/siteswap", getSiteswap)
	base.POST("/siteswap", createSiteswap)

	// New siteswap generation endpoints
	base.GET("/generate", generatePatternsHandler(siteswapService))
	base.GET("/diagram", generateDiagramHandler(siteswapService))

	// Siteswap info endpoint
	base.GET("/siteswap/:pattern", getSiteswapInfoHandler(siteswapService))
}

// Handler logic for getting a siteswap
func getSiteswap(c *gin.Context) {
	c.JSON(200, gin.H{
		"message": "TODO implement",
	})
}

// Handler logic for creating a new siteswap
func createSiteswap(c *gin.Context) {
	c.JSON(400, gin.H{
		"message": "TODO implement",
	})
}

// generatePatternsHandler returns a handler for generating siteswap patterns
func generatePatternsHandler(siteswapService *service.SiteswapService) gin.HandlerFunc {
	return func(c *gin.Context) {
		// Parse query parameters
		queryParams, err := params.ParseGenerateParams(c.Request.URL.Query())
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})
			return
		}

		// Generate patterns
		result, err := siteswapService.GeneratePatterns(queryParams)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": err.Error(),
			})
			return
		}

		c.JSON(http.StatusOK, result)
	}
}

// generateDiagramHandler returns a handler for generating siteswap diagrams
func generateDiagramHandler(siteswapService *service.SiteswapService) gin.HandlerFunc {
	return func(c *gin.Context) {
		// Parse query parameters
		queryParams, err := params.ParseDiagramParams(c.Request.URL.Query())
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})
			return
		}

		// Generate diagram
		result, err := siteswapService.GenerateDiagram(queryParams)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": err.Error(),
			})
			return
		}

		c.JSON(http.StatusOK, result)
	}
}

// getSiteswapInfoHandler returns a handler for analyzing siteswap patterns
func getSiteswapInfoHandler(siteswapService *service.SiteswapService) gin.HandlerFunc {
	return func(c *gin.Context) {
		pattern := c.Param("pattern")
		if pattern == "" {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": "pattern parameter is required",
			})
			return
		}

		// Analyze the siteswap
		result := siteswapService.GetSiteswapInfo(pattern)

		if !result.Valid {
			c.JSON(http.StatusBadRequest, result)
			return
		}

		c.JSON(http.StatusOK, result)
	}
}
