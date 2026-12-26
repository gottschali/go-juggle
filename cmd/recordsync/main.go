// recordsync scrapes the ball, club or ring patterns of juggling-records.com into a local
// JSON file (#320): per pattern its canonical siteswap, modifier text,
// number of distinct jugglers and the top three records.
//
//	recordsync [-prop clubs] [-props 3,4,5] [-limit N] [-delay 5s] [-cache DIR] [-out FILE] [-seed FILE]
//
// -prop picks the list: balls (the default), clubs or rings. -seed also
// writes the popular siteswaps the app seeds its catalog from,
// internal/builtin/data/jugglingrecords.json, replacing only the entries
// of that list. A club or ring pattern thrown in a way the animator shows
// (in doubles, in pancakes) is an entry of its own, with its animation.
//
//	recordsync import [-delay 5s] [-limit N] [-cache DIR] [-max-age D] [-out FILE]
//
// import refreshes the records of the seeded siteswaps in DATABASE_URL; the
// image carries the binary, for a weekly scheduled job. -out writes them to
// a file instead: the dev seed's snapshot.
//
// One request every -delay (default 5s), robots.txt obeyed, every page cached
// on disk for -max-age (default a week), so a re-run resumes where an
// interrupted one stopped and a weekly cron refetches only stale pages.
package main

import (
	"context"
	"flag"
	"log"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/gottschali/go-juggle/internal/recordsync"
)

const userAgent = "GoJuggleRecordSync/1.0 (+https://github.com/gottschali/go-juggle; weekly juggling-record index for a juggling goal app)"

// runImport is apart from main so that stop runs before main exits with an
// error.
func runImport(args []string) error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	return importRecords(ctx, args)
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "import" {
		if err := runImport(os.Args[2:]); err != nil {
			log.Fatal(err)
		}
		return
	}
	prop := flag.String("prop", "balls", "the list to read: balls, clubs or rings")
	props := flag.String("props", "", "comma-separated prop counts (default all)")
	limit := flag.Int("limit", 0, "stop after N patterns (0 for all)")
	delay := flag.Duration("delay", 5*time.Second, "pause between requests")
	cache := flag.String("cache", ".cache/recordsync", "directory for raw pages")
	maxAge := flag.Duration("max-age", 7*24*time.Hour, "refetch cached pages older than this")
	out := flag.String("out", "juggling-records.json", "output file")
	seed := flag.String("seed", "", "also write the popular siteswaps to seed to this file")
	flag.Parse()

	var counts []int
	for s := range strings.SplitSeq(*props, ",") {
		if n, err := strconv.Atoi(strings.TrimSpace(s)); err == nil {
			counts = append(counts, n)
		}
	}
	kind, ok := recordsync.KindOf(*prop)
	if !ok {
		log.Fatalf("-prop %q: not balls, clubs or rings", *prop)
	}
	f := &recordsync.Fetcher{UserAgent: userAgent, Delay: *delay, CacheDir: *cache, MaxAge: *maxAge}
	if err := runSync(f, recordsync.Options{Kind: kind, Props: counts, Limit: *limit}, *out, *seed); err != nil {
		log.Fatal(err)
	}
}

// runSync is apart from main so that stop runs before main exits with an
// error.
func runSync(f *recordsync.Fetcher, opts recordsync.Options, out, seed string) error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	lg := log.Default()
	res, err := recordsync.Run(ctx, f, opts, lg, func(c recordsync.File) {
		_ = recordsync.Write(out, c)
	})
	if len(res.Patterns) > 0 {
		res.Groups = recordsync.Groups(res.Patterns)
		if werr := recordsync.Write(out, res); werr != nil {
			return werr
		}
	}
	if err != nil {
		return err
	}
	if seed != "" {
		if err := recordsync.WriteSeed(seed, recordsync.SeedEntries(res)); err != nil {
			return err
		}
	}
	lg.Printf("wrote %d patterns, %d groups to %s", len(res.Patterns), len(res.Groups), out)
	return nil
}
