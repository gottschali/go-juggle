// Package main is the entry point for the web application.
// Initializes the Gin router, sets up the web routes.
package main

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/gottschali/go-juggle/internal/builtin"
	"github.com/gottschali/go-juggle/internal/db"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/gottschali/go-juggle/internal/web"

	"github.com/gin-gonic/gin"
	_ "github.com/jackc/pgx/v5/stdlib" // registers the "pgx" driver with database/sql
	"github.com/joho/godotenv"
)

// sessionCleanupInterval is deliberately coarse: expired sessions are
// already excluded from auth lookups, so this is just housekeeping.
const sessionCleanupInterval = 24 * time.Hour

// runSessionCleanup purges expired sessions on an interval until ctx is
// canceled. Meant to run in its own goroutine.
func runSessionCleanup(ctx context.Context, auth *service.AuthService) {
	ticker := time.NewTicker(sessionCleanupInterval)
	defer ticker.Stop()
	for {
		if err := auth.PurgeExpiredSessions(ctx); err != nil {
			log.Printf("session cleanup: %v", err)
		}
		select {
		case <-ticker.C:
		case <-ctx.Done():
			return
		}
	}
}

func main() {
	// .env is optional and gitignored; only local dev relies on it.
	// Real deploys set env vars directly, so a missing file is fine.
	if err := godotenv.Load(); err != nil && !os.IsNotExist(err) {
		log.Fatalf("Failed to load .env: %v", err)
	}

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

	deps := web.Deps{}

	// DATABASE_URL is optional: without it, the server still serves the
	// siteswap-only endpoints, just none of the DB-backed routes. Local dev
	// and CI don't run a Postgres service today.
	if dsn := os.Getenv("DATABASE_URL"); dsn != "" {
		ctx := context.Background()

		migrationDB, err := sql.Open("pgx", dsn)
		if err != nil {
			log.Fatalf("Failed to open migration connection: %v", err)
		}
		if err := db.Migrate(ctx, migrationDB); err != nil {
			log.Fatalf("Failed to run migrations: %v", err)
		}
		if err := migrationDB.Close(); err != nil {
			log.Fatalf("Failed to close migration connection: %v", err)
		}

		pool, err := db.NewPool(ctx, dsn)
		if err != nil {
			log.Fatalf("Failed to open database pool: %v", err)
		}
		defer pool.Close()

		deps.Queries = dbgen.New(pool)
		deps.DB = pool
		// Catalog rows an older analysis filled; stale facts only make the
		// trick filters a little off, so this doesn't stop the server either.
		// It runs before the built-in lists, so they find rows already in
		// their canonical form rather than adding a second one beside them.
		if n, err := service.RefreshSiteswapAnalyses(ctx, pool, deps.Queries); err != nil {
			log.Printf("Failed to refresh siteswap analyses: %v", err)
		} else if n > 0 {
			log.Printf("Re-analysed %d siteswaps", n)
		}
		if n, err := service.RefreshTriviaPatterns(ctx, deps.Queries); err != nil {
			log.Printf("Failed to refresh trivia patterns: %v", err)
		} else if n > 0 {
			log.Printf("Refiled %d trivia facts", n)
		}
		// The built-in lists are nice to have, not load-bearing: a failure
		// is logged and retried on the next boot rather than keeping the
		// server down.
		if err := builtin.Seed(ctx, pool, deps.Queries); err != nil {
			log.Printf("Failed to load built-in lists: %v", err)
		}
		go runSessionCleanup(ctx, service.NewAuthService(deps.Queries))
	}

	web.SetupRoutes(router, deps)
	// PORT allows running multiple instances side by side
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	// gin's router.Run would use http.ListenAndServe's zero timeouts, where
	// a connection that sends its request a byte at a time (or never
	// finishes reading the response) holds its goroutine and socket for as
	// long as it likes. These bound every phase instead.
	srv := &http.Server{
		Addr:    ":" + port,
		Handler: router,
		// Generous: the largest response is the ~3.8 MB wasm module, which
		// a slow mobile connection may legitimately take a while over.
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      120 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatalf("Failed to start server: %v", err)
	}
}
