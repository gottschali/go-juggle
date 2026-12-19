package service

import (
	"context"
	"fmt"
	"slices"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/recordsync"
	"github.com/jackc/pgx/v5/pgtype"
)

// recordSource names juggling-records.com in pattern_record.
const recordSource = "juggling-records"

// recordProps are the props juggling-records.com keeps solo lists of that
// recordsync reads.
var recordProps = []dbgen.PropKind{dbgen.PropKindBalls, dbgen.PropKindClubs, dbgen.PropKindRings}

// RecordService keeps what jugglers elsewhere have done on a siteswap.
type RecordService struct{ q *dbgen.Queries }

// NewRecordService constructs a RecordService.
func NewRecordService(q *dbgen.Queries) *RecordService { return &RecordService{q: q} }

// Save replaces notation's records with prop with what was just read; no
// prop means balls, the only list there was at first.
func (s *RecordService) Save(ctx context.Context, notation, prop string, r recordsync.Records) error {
	kind := dbgen.PropKindBalls
	if prop != "" {
		kind = dbgen.PropKind(prop)
		if !slices.Contains(recordProps, kind) {
			return fmt.Errorf("records: %s: no record list for %q", notation, prop)
		}
	}
	siteswapID, err := GetOrCreateSiteswap(ctx, s.q, notation)
	if err != nil {
		return err
	}
	now := requiredTimestamptz(time.Now())
	for _, u := range []struct {
		metric dbgen.Metric
		best   *recordsync.Best
	}{{dbgen.MetricCatches, r.Catches}, {dbgen.MetricDuration, r.Seconds}} {
		if u.best == nil {
			continue
		}
		on, err := time.Parse(time.DateOnly, u.best.Date)
		if err := s.q.UpsertPatternRecord(ctx, dbgen.UpsertPatternRecordParams{
			SiteswapID: siteswapID, Source: recordSource, Metric: u.metric,
			Jugglers: int32(u.best.Jugglers), Median: int32(u.best.Median), P75: int32(u.best.P75), Best: int32(u.best.Best),
			Holder: u.best.Juggler, HolderCountry: pgtype.Text{String: u.best.Country, Valid: u.best.Country != ""},
			PerformedOn: pgtype.Date{Time: on, Valid: err == nil}, Url: u.best.URL, FetchedAt: now, Prop: kind,
		}); err != nil {
			return fmt.Errorf("records: save %s: %w", notation, err)
		}
	}
	return nil
}
