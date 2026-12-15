// edgesync maintains the local index of Juggling Edge events that the
// Edge attendance import places on the map. It is a job for cron or a
// GitHub Action, not a server process.
//
//	edgesync backfill [-from 2000]   walk events.php by year, past and future
//	edgesync fill [-limit N]         fetch event.php for attended ids the index lacks
//	edgesync feed                    index the latest-events RSS feed
//	edgesync place [-all] [-limit N] geocode events that have no exact place
//
// DATABASE_URL names the database. Requests to Edge are spaced by -delay
// (default 5s), identify themselves, read only events.php, event.php and the
// feed, and obey robots.txt. The geocoder is the public Nominatim at one
// request per second, with every answer cached permanently.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"os"
	"os/signal"
	"strconv"
	"time"

	"github.com/gottschali/go-juggle/internal/db"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/edgesync"
)

const userAgent = "GoJuggleEdgeSync/1.0 (+https://github.com/gottschali/go-juggle; event index for a personal juggling map)"

func main() {
	if len(os.Args) < 2 {
		fmt.Fprintln(os.Stderr, "usage: edgesync backfill|fill|feed|place [flags]")
		os.Exit(2)
	}
	cmd := os.Args[1]
	fs := flag.NewFlagSet(cmd, flag.ExitOnError)
	delay := fs.Duration("delay", 5*time.Second, "pause between requests to jugglingedge.com")
	from := fs.Int("from", 2000, "backfill: first year to walk")
	limit := fs.Int("limit", 0, "fill, place: stop after N events (0 for all)")
	all := fs.Bool("all", false, "place: also events nobody attends")
	_ = fs.Parse(os.Args[2:])

	if err := run(cmd, *delay, *from, *limit, *all); err != nil {
		log.Fatal(err)
	}
}

// run does the work of main, so its deferred cleanup runs before main
// exits with an error.
func run(cmd string, delay time.Duration, from, limit int, all bool) error {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		return errors.New("DATABASE_URL is not set")
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	pool, err := db.NewPool(ctx, dsn)
	if err != nil {
		return err
	}
	defer pool.Close()

	store := edgesync.PGStore{Q: dbgen.New(pool)}
	s := &edgesync.Syncer{
		Store:   store,
		Fetcher: &edgesync.Fetcher{UserAgent: userAgent, Delay: delay},
		Geocode: &edgesync.Nominatim{UserAgent: userAgent, Cache: store, MinInterval: 1100 * time.Millisecond},
		Log:     log.Default(),
	}
	switch cmd {
	case "backfill":
		frames := []string{"Future"}
		for y := time.Now().Year(); y >= from; y-- {
			frames = append(frames, strconv.Itoa(y))
		}
		return s.Backfill(ctx, frames)
	case "fill":
		return s.FillMissing(ctx, limit)
	case "feed":
		return s.Feed(ctx)
	case "place":
		return s.PlaceAll(ctx, !all, limit)
	default:
		return fmt.Errorf("unknown command %q", cmd)
	}
}
