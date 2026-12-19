package recordsync

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"strconv"
)

// Best is the highest result on record for a siteswap in one unit.
type Best struct {
	Steps
	Juggler string `json:"juggler,omitempty"`
	Country string `json:"country,omitempty"`
	Date    string `json:"date,omitempty"` // YYYY-MM-DD, or ""
	URL     string `json:"url"`            // the record's page
}

// Records are a siteswap's records now. A unit nobody logged is nil.
type Records struct {
	Catches *Best `json:"catches,omitempty"`
	Seconds *Best `json:"seconds,omitempty"`
}

// SnapshotEntry is one siteswap's records as `recordsync import -out`
// writes them, for the dev seed (internal/devseed) to load offline.
type SnapshotEntry struct {
	Siteswap string `json:"siteswap"`
	// Prop is the list the records are from: balls, clubs or rings; empty
	// for balls.
	Prop    string  `json:"prop,omitempty"`
	Records Records `json:"records"`
}

// WriteSnapshot saves the entries as indented JSON, without the record
// holders' names: the app never shows them, and a fixture needn't hold them.
func WriteSnapshot(path string, entries []SnapshotEntry) error {
	for _, e := range entries {
		for _, b := range []*Best{e.Records.Catches, e.Records.Seconds} {
			if b != nil {
				b.Juggler = ""
			}
		}
	}
	b, err := json.MarshalIndent(entries, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, append(b, '\n'), 0o644)
}

// Refresh reads a seed entry's pattern pages and summarises their records.
func Refresh(ctx context.Context, f *Fetcher, e SeedEntry) (Records, error) {
	var rows []Record
	pageOf := map[string]int{} // record id -> pattern page, for a row without its own page
	for _, id := range e.Pages {
		b, err := f.Page(ctx, id)
		if err != nil {
			return Records{}, fmt.Errorf("pattern %d: %w", id, err)
		}
		page := ParsePage(b)
		for _, r := range page.Rows {
			pageOf[r.RecordID] = id
		}
		rows = append(rows, page.Rows...)
	}
	// A seeded siteswap has records, though a member page added since may
	// have none yet: none on any page means the pages changed.
	if len(rows) == 0 {
		return Records{}, fmt.Errorf("pages %v: no records", e.Pages)
	}
	best := func(s *Steps, value func(Record) int) *Best {
		if s == nil {
			return nil
		}
		for _, r := range rows {
			if value(r) != s.Best {
				continue
			}
			url := BaseURL + "/pattern?p=" + strconv.Itoa(pageOf[r.RecordID])
			if r.RecordID != "" {
				url = BaseURL + "/view_record?r=" + r.RecordID
			}
			return &Best{Steps: *s, Juggler: r.Juggler, Country: r.Country, Date: r.Date, URL: url}
		}
		return nil
	}
	l := ladder(rows)
	return Records{
		Catches: best(l.Catches, func(r Record) int { return r.Catches }),
		Seconds: best(l.Seconds, func(r Record) int { return r.Seconds }),
	}, nil
}
