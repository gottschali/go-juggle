package apiwire

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/danielgtaylor/huma/v2"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestIDParsing(t *testing.T) {
	const (
		// A real UUIDv7, as apps/web/src/lib/uuid.ts mints them.
		v7 = "01935f3b-7c4a-7def-8123-0123456789ab"
		// crypto.randomUUID() is v4: the easy mistake, and the one that
		// silently costs the primary key its append-ordering.
		v4 = "7f3a9c12-5e8d-4b1a-9c30-1f2e4d6a8b90"
	)
	for _, tc := range []struct {
		name  string
		text  string
		id    bool // ID accepts it
		newID bool // NewID accepts it
	}{
		{"v7", v7, true, true},
		// Ids that refer to an existing row are not re-litigated: whatever
		// is stored is already named, and a wrong one is a 404.
		{"v4", v4, true, false},
		{"v1", "c232ab00-9414-11ec-b3c8-9f6bdeced846", true, false},
		{"nil uuid", "00000000-0000-0000-0000-000000000000", true, false},
		{"v7 bits but the wrong variant", "01935f3b-7c4a-7def-0123-0123456789ab", true, false},
		{"not a uuid at all", "up-next", false, false},
		{"empty", "", false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var id ID
			err := id.UnmarshalText([]byte(tc.text))
			assert.Equal(t, tc.id, (err == nil))
			// NewID parses like ID, then its resolver, which huma runs on
			// the parsed request, checks the version.
			var newID NewID
			err = newID.UnmarshalText([]byte(tc.text))
			if err == nil {
				if errs := newID.Resolve(nil, huma.NewPathBuffer([]byte("body.id"), 0)); len(errs) > 0 {
					err = errs[0]
				}
			}
			assert.Equal(t, tc.newID, (err == nil))
		})
	}
}

// TestIDJSON checks an ID round-trips through a JSON body, and that the
// zero ID, a nullable column with nothing in it, goes out as null.
func TestIDJSON(t *testing.T) {
	const v7 = "01935f3b-7c4a-7def-8123-0123456789ab"
	var body struct {
		ID   ID `json:"id"`
		None ID `json:"none"`
	}
	err := json.Unmarshal([]byte(`{"id":"`+v7+`"}`), &body)
	require.NoError(t, err)
	require.True(t, body.ID.Valid, "id parsed as %+v, none as %+v", body.ID, body.None)
	require.False(t, body.None.Valid, "id parsed as %+v, none as %+v", body.ID, body.None)
	out := must.OK(json.Marshal(body))(t)
	want := `{"id":"` + v7 + `","none":null}`
	assert.Equal(t, want, string(out))
}
