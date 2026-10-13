package web

import (
	"time"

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
// pgUUID, pgText, and pgTime below centralize the conversion instead.

func pgUUID(u pgtype.UUID) string {
	return u.String()
}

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

func pgTime(t pgtype.Timestamptz) string {
	return t.Time.Format(time.RFC3339)
}

// pgTimeOptional is pgTime for a nullable timestamptz (ended_at, deadline,
// achieved_at, last_practiced_at, ...).
func pgTimeOptional(t pgtype.Timestamptz) *string {
	if !t.Valid {
		return nil
	}
	s := pgTime(t)
	return &s
}

// pgUUIDOptional is pgUUID for a nullable uuid (practice_log.session_id),
// so "no session" round-trips as JSON null rather than an empty string.
func pgUUIDOptional(u pgtype.UUID) *string {
	if !u.Valid {
		return nil
	}
	s := pgUUID(u)
	return &s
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
