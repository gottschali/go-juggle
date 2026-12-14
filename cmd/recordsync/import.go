package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"os"
	"time"

	"github.com/gottschali/go-juggle/internal/builtin"
	"github.com/gottschali/go-juggle/internal/db"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/recordsync"
	"github.com/gottschali/go-juggle/internal/service"
)

// importRecords refreshes the records of the seeded siteswaps in the
// database. It fetches only their pattern pages (some 260, so about 20
// minutes), keeps no cache, and leaves migrating to the server. A siteswap
// that fails keeps what it had.
func importRecords(ctx context.Context, args []string) error {
	fs := flag.NewFlagSet("import", flag.ExitOnError)
	delay := fs.Duration("delay", 5*time.Second, "pause between requests")
	limit := fs.Int("limit", 0, "stop after N siteswaps (0 for all)")
	_ = fs.Parse(args)

	var entries []recordsync.SeedEntry
	if err := json.Unmarshal(builtin.JugglingRecordsSeed(), &entries); err != nil {
		return fmt.Errorf("seed data: %w", err)
	}
	if *limit > 0 && len(entries) > *limit {
		entries = entries[:*limit]
	}
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		return errors.New("DATABASE_URL is not set")
	}
	pool, err := db.NewPool(ctx, dsn)
	if err != nil {
		return err
	}
	defer pool.Close()
	records := service.NewRecordService(dbgen.New(pool))

	f := &recordsync.Fetcher{UserAgent: userAgent, Delay: *delay}
	failed := 0
	for _, e := range entries {
		r, err := recordsync.Refresh(ctx, f, e)
		if err == nil {
			err = records.Save(ctx, e.Siteswap, r)
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if err != nil {
			log.Printf("%s: %v", e.Siteswap, err)
			failed++
		}
	}
	log.Printf("refreshed the records of %d siteswaps, %d failed", len(entries)-failed, failed)
	if failed > 0 {
		return fmt.Errorf("%d siteswaps failed", failed)
	}
	return nil
}
