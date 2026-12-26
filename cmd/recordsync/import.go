package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"os"
	"slices"
	"time"

	"github.com/gottschali/go-juggle/internal/builtin"
	"github.com/gottschali/go-juggle/internal/db"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/recordsync"
	"github.com/gottschali/go-juggle/internal/service"
)

// importRecords refreshes the records of the seeded siteswaps in the
// database. It fetches only their pattern pages (some 260, so about 20
// minutes), keeps no cache unless given one, and leaves migrating to the
// server. A siteswap that fails keeps what it had.
//
// With -out it writes the records to a file instead, as the dev seed's
// snapshot: `recordsync import -cache .cache/recordsync -max-age 8760h
// -out internal/devseed/data/pattern_records.json` makes it offline from a
// scrape's page cache.
func importRecords(ctx context.Context, args []string) error {
	fs := flag.NewFlagSet("import", flag.ExitOnError)
	delay := fs.Duration("delay", 5*time.Second, "pause between requests")
	limit := fs.Int("limit", 0, "stop after N siteswaps (0 for all)")
	cache := fs.String("cache", "", "read and keep raw pages in this directory (default none)")
	maxAge := fs.Duration("max-age", 7*24*time.Hour, "with -cache, refetch pages older than this")
	out := fs.String("out", "", "write the records to this JSON file instead of DATABASE_URL")
	_ = fs.Parse(args)

	var entries []recordsync.SeedEntry
	if err := json.Unmarshal(builtin.JugglingRecordsSeed(), &entries); err != nil {
		return fmt.Errorf("seed data: %w", err)
	}
	// Records are kept per siteswap and prop, so a variant's (a cascade in
	// doubles) would stand for the plain siteswap's.
	entries = slices.DeleteFunc(entries, func(e recordsync.SeedEntry) bool { return e.Variant != "" })
	if *limit > 0 && len(entries) > *limit {
		entries = entries[:*limit]
	}

	var save func(context.Context, string, string, recordsync.Records) error
	var snapshot []recordsync.SnapshotEntry
	if *out != "" {
		save = func(_ context.Context, notation, prop string, r recordsync.Records) error {
			snapshot = append(snapshot, recordsync.SnapshotEntry{Siteswap: notation, Prop: prop, Records: r})
			return nil
		}
	} else {
		dsn := os.Getenv("DATABASE_URL")
		if dsn == "" {
			return errors.New("DATABASE_URL is not set")
		}
		pool, err := db.NewPool(ctx, dsn)
		if err != nil {
			return err
		}
		defer pool.Close()
		save = service.NewRecordService(dbgen.New(pool)).Save
	}

	f := &recordsync.Fetcher{UserAgent: userAgent, Delay: *delay, CacheDir: *cache, MaxAge: *maxAge}
	failed := 0
	for _, e := range entries {
		r, err := recordsync.Refresh(ctx, f, e)
		if err == nil {
			err = save(ctx, e.Siteswap, e.Prop, r)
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
	if *out != "" {
		if err := recordsync.WriteSnapshot(*out, snapshot); err != nil {
			return err
		}
	}
	if failed > 0 {
		return fmt.Errorf("%d siteswaps failed", failed)
	}
	return nil
}
