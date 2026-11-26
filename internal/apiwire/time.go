package apiwire

import (
	"encoding/json"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/jackc/pgx/v5/pgtype"
)

// Time is a timestamp in a response body: RFC 3339 in UTC to the second,
// or null for none, a nullable column with nothing in it. A field that can
// be none says so with a nullable:"true" tag.
//
// Every time the API sends has the one shape, so two of them compare as
// strings the way they compare as times: the app sorts by them that way.
// Fractional seconds would break that ("12:00:00.5Z" sorts before
// "12:00:00Z"), and so would a server's local offset changing.
type Time pgtype.Timestamptz

// MarshalJSON is the time as an RFC 3339 string in UTC, or null for none.
func (t Time) MarshalJSON() ([]byte, error) {
	if !t.Valid {
		return []byte("null"), nil
	}
	return json.Marshal(t.Time.UTC().Format(time.RFC3339))
}

// UnmarshalJSON reads what MarshalJSON writes, for the API's Go clients:
// an RFC 3339 string, or null for none.
func (t *Time) UnmarshalJSON(b []byte) error {
	if string(b) == "null" {
		*t = Time{}
		return nil
	}
	var v time.Time
	if err := json.Unmarshal(b, &v); err != nil {
		return err
	}
	*t = Time{Time: v, Valid: true}
	return nil
}

// Schema is a fresh schema on every call, like ID's.
func (Time) Schema(huma.Registry) *huma.Schema {
	return &huma.Schema{Type: huma.TypeString, Format: "date-time"}
}
