package web

import (
	"encoding/json"
	"time"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
)

// Response bodies (trickBody, tagBody, userOutput, ...) deliberately use
// plain Go types rather than embedding dbgen's pgtype.UUID/Text/Timestamptz
// fields directly, even though that would cut out the field-by-field
// conversion below. pgtype's types round-trip correctly through
// encoding/json (they implement MarshalJSON), but huma's OpenAPI schema
// generation reflects a type's Go struct shape rather than sniffing its
// MarshalJSON output, and none of them implement huma.SchemaProvider or
// encoding.TextUnmarshaler either. Response bodies built from them would
// document (and any client generated from that spec would type) `id` as
// `{Bytes: string, Valid: boolean}` instead of a plain UUID string, while
// still serializing correctly at runtime — a schema/reality mismatch that
// would only surface once something starts trusting the docs.
//
// pgText and the others below centralize the conversion instead. Uuids
// and timestamps are the exception: ID (id.go) and Time are pgtype's types
// documenting themselves as a uuid and a date-time string, so bodies carry
// them as they are.

// handSideOptional is a log's or goal's side as JSON, nil when unset.
func handSideOptional(s dbgen.NullHandSide) *string {
	if !s.Valid {
		return nil
	}
	side := string(s.HandSide)
	return &side
}

// handSide reads a request's side ("left", "right", or "" for none; huma
// checks the enum).
func handSide(s string) dbgen.NullHandSide {
	return dbgen.NullHandSide{HandSide: dbgen.HandSide(s), Valid: s != ""}
}

// pgText converts a nullable pgtype.Text to *string, so JSON NULL and Go's
// zero value stay distinguishable ("" vs absent) the way the DB intended.
func pgText(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	return &t.String
}

// Time is a timestamp in a response body: RFC 3339 in UTC to the second,
// or null for none, a nullable column with nothing in it. A field that can
// be none says so with a nullable:"true" tag.
//
// Every time the API sends has the one shape, so two of them compare as
// strings the way they compare as times: the app sorts by them that way.
// Fractional seconds would break that ("12:00:00.5Z" sorts before
// "12:00:00Z"), and so would a server's local offset changing.
type Time pgtype.Timestamptz

// timeOf is t as a Time, for a time computed rather than read from a column.
func timeOf(t time.Time) Time { return Time{Time: t, Valid: true} }

// MarshalJSON is the time as an RFC 3339 string in UTC, or null for none.
func (t Time) MarshalJSON() ([]byte, error) {
	if !t.Valid {
		return []byte("null"), nil
	}
	return json.Marshal(t.Time.UTC().Format(time.RFC3339))
}

// Schema is a fresh schema on every call, like ID's.
func (Time) Schema(huma.Registry) *huma.Schema {
	return &huma.Schema{Type: huma.TypeString, Format: "date-time"}
}

// pgInt4Optional converts a nullable pgtype.Int4 to *int32
// (goal.window_sessions).
func pgInt4Optional(i pgtype.Int4) *int32 {
	if !i.Valid {
		return nil
	}
	return &i.Int32
}

// pgInt2Optional converts a nullable pgtype.Int2 to *int16
// (tricks.difficulty/num_props, trick_notes.difficulty).
func pgInt2Optional(i pgtype.Int2) *int16 {
	if !i.Valid {
		return nil
	}
	return &i.Int16
}

// pgNumeric converts a nullable pgtype.Numeric to *float64. Every
// aggregate/value column practice logging touches is cast to ::numeric in
// SQL specifically so it round-trips through here rather than a primitive
// Go type that would panic scanning a real NULL (see
// internal/db/queries/profile_stats.sql and practice_log's
// sum_value/max_value/min_value).
func pgNumeric(n pgtype.Numeric) *float64 {
	if !n.Valid {
		return nil
	}
	f, err := n.Float64Value()
	if err != nil || !f.Valid {
		return nil
	}
	return &f.Float64
}

// pgDateOptional renders a nullable date column (practice_session's
// scheduled_for) as a plain YYYY-MM-DD day. A plan is for a day, not for
// an instant, so it must not pick up a timezone on the way out.
func pgDateOptional(d pgtype.Date) *string {
	if !d.Valid {
		return nil
	}
	s := d.Time.Format(time.DateOnly)
	return &s
}

// pgNumericOrZero is pgNumeric where the column is NOT NULL, so the
// caller has no null case to render (a criterion's target).
func pgNumericOrZero(n pgtype.Numeric) float64 {
	if f := pgNumeric(n); f != nil {
		return *f
	}
	return 0
}
