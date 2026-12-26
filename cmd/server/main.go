// Package main is the entry point for the web application.
// Migrates the database, loads the built-in data and serves the web routes.
package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"github.com/gottschali/go-juggle/internal/blobstore"
	"github.com/gottschali/go-juggle/internal/builtin"
	"github.com/gottschali/go-juggle/internal/db"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/devseed"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/gottschali/go-juggle/internal/web"
	"github.com/gottschali/go-juggle/internal/webpush"

	_ "github.com/jackc/pgx/v5/stdlib" // registers the "pgx" driver with database/sql
)

// sessionCleanupInterval is deliberately coarse: expired sessions are
// already excluded from auth lookups, so this is just housekeeping.
const sessionCleanupInterval = 24 * time.Hour

// pushSweepInterval is how often the server looks for announcements and
// reminders to push: a reminder arrives within this of its hour.
const pushSweepInterval = 5 * time.Minute

// runPushSweep pushes what is due on an interval until ctx is canceled.
// Meant to run in its own goroutine.
func runPushSweep(ctx context.Context, push *service.PushService) {
	ticker := time.NewTicker(pushSweepInterval)
	defer ticker.Stop()
	for {
		if err := push.Sweep(ctx, time.Now()); err != nil {
			log.Printf("push sweep: %v", err)
		}
		select {
		case <-ticker.C:
		case <-ctx.Done():
			return
		}
	}
}

func runBadgeRecalculation(ctx context.Context, profiles *service.ProfileService) {
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()
	for {
		if err := profiles.RecalculateBadges(ctx); err != nil {
			log.Printf("profile badges: %v", err)
		}
		select {
		case <-ticker.C:
		case <-ctx.Done():
			return
		}
	}
}

// vapidFromEnv reads the web push key (#224) from VAPID_PRIVATE_KEY and
// its contact from VAPID_SUBJECT (a mailto: or https: URL); `go run
// ./cmd/vapidkey` makes a key. Without them the server pushes nothing.
func vapidFromEnv() *webpush.VAPID {
	key := os.Getenv("VAPID_PRIVATE_KEY")
	if key == "" {
		log.Print("VAPID_PRIVATE_KEY is not set: push notifications are off")
		return nil
	}
	vapid, err := webpush.NewVAPID(key, os.Getenv("VAPID_SUBJECT"))
	if err != nil {
		log.Printf("Push notifications are off: %v", err)
		return nil
	}
	return vapid
}

// runSessionCleanup purges expired sessions, and guests unused for a year, on an interval until ctx is
// canceled. Meant to run in its own goroutine.
func runSessionCleanup(ctx context.Context, auth *service.AuthService) {
	ticker := time.NewTicker(sessionCleanupInterval)
	defer ticker.Stop()
	for {
		if err := auth.PurgeExpiredSessions(ctx); err != nil {
			log.Printf("session cleanup: %v", err)
		}
		if n, err := auth.PurgeInactiveGuests(ctx); err != nil {
			log.Printf("guest cleanup: %v", err)
		} else if n > 0 {
			log.Printf("guest cleanup: deleted %d guests unused for %v", n, service.GuestSessionTTL)
		}
		select {
		case <-ticker.C:
		case <-ctx.Done():
			return
		}
	}
}

func runMediaSweep(ctx context.Context, media *service.MediaService) {
	ticker := time.NewTicker(time.Hour)
	defer ticker.Stop()
	for {
		sweepCtx, cancel := context.WithTimeout(ctx, 5*time.Minute)
		err := media.Sweep(sweepCtx, time.Now())
		cancel()
		if err != nil {
			log.Printf("media sweep: %v", err)
		}
		select {
		case <-ticker.C:
		case <-ctx.Done():
			return
		}
	}
}

// devAccounts are the seeded logins the header's dev menu switches to: the
// first seeded user, who owns the example data, and the admin.
func devAccounts() map[string]web.DevAccount {
	accounts := map[string]web.DevAccount{}
	for i, u := range devseed.TestUsers {
		switch {
		case i == 0:
			accounts["example"] = web.DevAccount{Email: u.Email, Password: u.Password}
		case u.Admin:
			accounts["admin"] = web.DevAccount{Email: u.Email, Password: u.Password}
		}
	}
	return accounts
}

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

// run serves until the server fails. It is apart from main so that its
// deferred cleanup runs before main exits with an error.
func run() error {
	deps := web.Deps{VAPID: vapidFromEnv()}
	store, err := blobstore.FromEnv()
	if err != nil {
		return fmt.Errorf("failed to configure media storage: %w", err)
	}
	deps.MediaStore = store
	if local, ok := store.(*blobstore.Local); ok {
		defer func() { _ = local.Close() }()
	}
	// GOJUGGLE_DEV=1 (make run) adds the dev routes: the animation review
	// saves into the repository's data file, so the server must run from
	// the repository's root.
	if os.Getenv("GOJUGGLE_DEV") == "1" {
		deps.DevReviewFile = "internal/builtin/data/libraryofjuggling-animation.json"
		if _, err := os.Stat(deps.DevReviewFile); err != nil {
			return fmt.Errorf("GOJUGGLE_DEV=1 needs the repository's root as the working directory: %w", err)
		}
		cache, err := os.UserCacheDir()
		if err != nil {
			cache = os.TempDir()
		}
		deps.DevGifCache = filepath.Join(cache, "go-juggle", "loj-gifs")
		deps.DevAccounts = devAccounts()
		log.Printf("Dev routes on: the animation review saves into %s", deps.DevReviewFile)
	}

	// DATABASE_URL is optional: without it, the server still serves the
	// siteswap-only endpoints, just none of the DB-backed routes. Local dev
	// and CI don't run a Postgres service today.
	if dsn := os.Getenv("DATABASE_URL"); dsn != "" {
		ctx := context.Background()

		migrationDB, err := sql.Open("pgx", dsn)
		if err != nil {
			return fmt.Errorf("failed to open migration connection: %w", err)
		}
		if err := db.Migrate(ctx, migrationDB); err != nil {
			return fmt.Errorf("failed to run migrations: %w", err)
		}
		if err := migrationDB.Close(); err != nil {
			return fmt.Errorf("failed to close migration connection: %w", err)
		}

		pool, err := db.NewPool(ctx, dsn)
		if err != nil {
			return fmt.Errorf("failed to open database pool: %w", err)
		}
		defer pool.Close()

		deps.Queries = dbgen.New(pool)
		deps.DB = pool
		if media := service.NewMediaService(deps.Queries, pool, store); media != nil {
			go runMediaSweep(ctx, media)
		}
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
		go runBadgeRecalculation(ctx, service.NewProfileService(deps.Queries))
		go runSessionCleanup(ctx, service.NewAuthService(deps.Queries))
		if deps.VAPID != nil {
			go runPushSweep(ctx, service.NewPushService(deps.Queries, deps.VAPID, &http.Client{Timeout: 10 * time.Second}))
		}
	}

	// PORT allows running multiple instances side by side
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	// http.ListenAndServe would use zero timeouts, where a connection that
	// sends its request a byte at a time (or never finishes reading the
	// response) holds its goroutine and socket for as long as it likes.
	// These bound every phase instead.
	srv := &http.Server{
		Addr:    ":" + port,
		Handler: web.LogRequests(web.NewHandler(deps)),
		// Generous: the largest response is the ~1.4 MB wasm module, which
		// a slow mobile connection may legitimately take a while over.
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      120 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return fmt.Errorf("failed to start server: %w", err)
	}
	return nil
}
