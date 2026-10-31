package web

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/gottschali/go-juggle/internal/must"
)

// TestTimeJSON checks every time goes out in the one shape the app sorts
// by as a string: RFC 3339 in UTC to the second, or null for none.
func TestTimeJSON(t *testing.T) {
	zurich, err := time.LoadLocation("Europe/Zurich")
	require.NoError(t, err)
	for _, tc := range []struct {
		name string
		time Time
		want string
	}{
		{"utc", timeOf(time.Date(2026, 10, 1, 12, 0, 0, 0, time.UTC)), `"2026-10-01T12:00:00Z"`},
		{"another zone", timeOf(time.Date(2026, 10, 1, 14, 0, 0, 0, zurich)), `"2026-10-01T12:00:00Z"`},
		{"fractional seconds", timeOf(time.Date(2026, 10, 1, 12, 0, 0, 500_000_000, time.UTC)), `"2026-10-01T12:00:00Z"`},
		{"none", Time(pgtype.Timestamptz{}), `null`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := must.OK(json.Marshal(tc.time))(t)
			assert.Equal(t, tc.want, string(got))
		})
	}
}
