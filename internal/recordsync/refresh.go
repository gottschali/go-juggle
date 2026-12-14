package recordsync

import (
	"context"
	"fmt"
	"strconv"
)

// Best is the highest result on record for a siteswap in one unit.
type Best struct {
	Steps
	Juggler string
	Country string
	Date    string // YYYY-MM-DD, or ""
	URL     string // the record's page
}

// Records are a siteswap's records now. A unit nobody logged is nil.
type Records struct {
	Catches *Best
	Seconds *Best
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
		// Every seeded pattern has records: none means the page changed.
		if len(page.Rows) == 0 {
			return Records{}, fmt.Errorf("pattern %d: no records on the page", id)
		}
		for _, r := range page.Rows {
			pageOf[r.RecordID] = id
		}
		rows = append(rows, page.Rows...)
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
