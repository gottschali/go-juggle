// Package main is the entry point for the web application.
// Initializes the Gin router, sets up the web routes.
package main

import (
	"log"

	"github.com/gottschali/go-juggle/internal/web"

	"github.com/gin-gonic/gin"
)

func main() {
	router := gin.Default()
	web.SetupRoutes(router)
	if err := router.Run(":8080"); err != nil {
		log.Fatalf("Failed to start server: %v", err)
	}
}
