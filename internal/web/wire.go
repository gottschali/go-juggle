package web

import (
	"time"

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
