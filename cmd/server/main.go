// Package main is the entry point for the web application.
// Initializes the Gin router, sets up the web routes.
package main

import (
	"log"
	"os"

	"github.com/gottschali/go-juggle/internal/web"

	"github.com/gin-gonic/gin"
)

func main() {
	// Set Gin to release mode for production (only if DEV is not set)
	if os.Getenv("DEV") == "" {
		gin.SetMode(gin.ReleaseMode)
	}

	router := gin.Default()

	// Configure trusted proxies - only trust localhost for development
	// In production, you should set this to your actual proxy IPs
	// Only configure if not in development mode
	if os.Getenv("DEV") == "" {
		err := router.SetTrustedProxies([]string{"127.0.0.1"})
		if err != nil {
			log.Fatalf("Failed to set trusted proxies: %v", err)
		}
	}

	web.SetupRoutes(router)
	// PORT allows running multiple instances side by side
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	if err := router.Run(":" + port); err != nil {
		log.Fatalf("Failed to start server: %v", err)
	}
}
