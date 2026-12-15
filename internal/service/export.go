package service

import (
	"context"
	"encoding/csv"
	"fmt"
	"io"
	"strconv"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

const practicePropColumn = "prop"

// practiceCSVHeader names the export's columns. Times are RFC 3339 in
// UTC; durations are in seconds. duration_seconds is the time of a
// catches log's run, when it was measured both ways. prop is the log's
// own, empty when it did not say.
var practiceCSVHeader = []string{
	"performed_at", "trick", "siteswap", "metric", "grain", "attempts",
	"sum_value", "max_value", "min_value", "side", practicePropColumn, "duration_seconds",
	"session_id", "session_started_at", "session_location", "log_id",
}

// WriteCSV is WritePracticeCSV with the service's queries.
func (s *PracticeLogService) WriteCSV(ctx context.Context, owner pgtype.UUID, w io.Writer) error {
	return WritePracticeCSV(ctx, s.q, owner, w)
}

// WritePracticeCSV writes every one of owner's practice logs, with its
// trick and session, as CSV: all their practice records in one file they
// can take elsewhere.
func WritePracticeCSV(ctx context.Context, q *dbgen.Queries, owner pgtype.UUID, w io.Writer) error {
	rows, err := q.ListLogsForExport(ctx, owner)
	if err != nil {
		return fmt.Errorf("export: logs: %w", err)
	}
	out := csv.NewWriter(w)
	if err := out.Write(practiceCSVHeader); err != nil {
		return fmt.Errorf("export: write: %w", err)
	}
	for _, r := range rows {
		record := []string{
			csvTime(r.PerformedAt),
			csvText(r.TrickName.String),
			csvText(r.Siteswap.String),
			string(r.Metric),
			string(r.Grain),
			strconv.Itoa(int(r.Attempts)),
			csvNumber(r.SumValue),
			csvNumber(r.MaxValue),
			csvNumber(r.MinValue),
			string(r.Side.HandSide),
			string(r.Prop.PropKind),
			csvNumber(r.DurationSeconds),
			csvUUID(r.SessionID),
			csvTime(r.SessionStartedAt),
			csvText(r.SessionLocation.String),
			csvUUID(r.ID),
		}
		if err := out.Write(record); err != nil {
			return fmt.Errorf("export: write: %w", err)
		}
	}
	out.Flush()
	if err := out.Error(); err != nil {
		return fmt.Errorf("export: write: %w", err)
	}
	return nil
}

// csvText prepares a free-text field for the CSV.
//
// A spreadsheet treats a cell starting with =, +, - or @ as a formula, so a
// trick named `=HYPERLINK("http://...")` would run on open rather than read
// as a name. Names are not always the exporter's own either: forking
// another user's public trick copies theirs. A leading apostrophe is the
// usual escape, and spreadsheets hide it again on display.
func csvText(s string) string {
	if s == "" {
		return s
	}
	switch s[0] {
	case '=', '+', '-', '@', '\t', '\r':
		return "'" + s
	}
	return s
}

func csvTime(t pgtype.Timestamptz) string {
	if !t.Valid {
		return ""
	}
	return t.Time.UTC().Format(time.RFC3339)
}

func csvNumber(n pgtype.Numeric) string {
	f := numericToFloat64(n)
	if f == nil {
		return ""
	}
	return strconv.FormatFloat(*f, 'f', -1, 64)
}

func csvUUID(u pgtype.UUID) string {
	if !u.Valid {
		return ""
	}
	return u.String()
}
