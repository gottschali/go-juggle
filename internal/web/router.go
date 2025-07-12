// Package web sets up the web routes for the application.
// Defines the endpoints and their handlers using Gin framework.
package web

import (
	"github.com/gin-gonic/gin"
)

const (
	apiPrefix  = "/api"
	apiVersion = "v1"
)

// SetupRoutes initializes the router with the application's routes.
func SetupRoutes(router *gin.Engine) {
	// Define your routes here
	base := router.Group(apiPrefix + "/" + apiVersion)
	base.GET("/siteswap", getSiteswap)
	base.POST("/siteswap", createSiteswap)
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
