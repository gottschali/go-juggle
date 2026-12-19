package devseed

import (
	"context"
	_ "embed"
	"encoding/json"
	"fmt"
	"log"

	"github.com/gottschali/go-juggle/internal/recordsync"
	"github.com/gottschali/go-juggle/internal/service"
)

// A snapshot of the juggling-records.com records of the siteswaps
// internal/builtin seeds, so a dev database suggests goals from them without
// the weekly import's 20 minutes of fetching. Regenerate it from a scrape's
// page cache with `recordsync import -cache .cache/recordsync -max-age 8760h
// -delay 0 -out internal/devseed/data/pattern_records.json`.
//
//go:embed data/pattern_records.json
var patternRecordsJSON []byte

// patternRecords loads the snapshot. Saving again only replaces the rows.
func (s *seeder) patternRecords(ctx context.Context) error {
	var entries []recordsync.SnapshotEntry
	if err := json.Unmarshal(patternRecordsJSON, &entries); err != nil {
		return fmt.Errorf("parse snapshot: %w", err)
	}
	records := service.NewRecordService(s.Q)
	for _, e := range entries {
		if err := records.Save(ctx, e.Siteswap, e.Prop, e.Records); err != nil {
			return err
		}
	}
	log.Printf("loaded the juggling-records of %d siteswaps", len(entries))
	return nil
}
