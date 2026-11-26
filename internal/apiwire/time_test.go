package apiwire

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestTimeJSON(t *testing.T) {
	at := Time{Time: time.Date(2026, 11, 26, 9, 30, 15, 0, time.UTC), Valid: true}
	b := must.OK(json.Marshal(at))(t)
	assert.JSONEq(t, `"2026-11-26T09:30:15Z"`, string(b))

	var back Time
	require.NoError(t, json.Unmarshal(b, &back))
	assert.True(t, at.Time.Equal(back.Time))
	assert.True(t, back.Valid)

	var none Time
	require.NoError(t, json.Unmarshal([]byte("null"), &none))
	assert.False(t, none.Valid)
	assert.Equal(t, "null", string(must.OK(json.Marshal(none))(t)))

	require.Error(t, json.Unmarshal([]byte(`"yesterday"`), &back))
}

func TestIDString(t *testing.T) {
	var id ID
	require.NoError(t, id.UnmarshalText([]byte("0192e4b4-6f3e-7a00-8000-000000000001")))
	assert.Equal(t, "0192e4b4-6f3e-7a00-8000-000000000001", id.String())
	assert.Empty(t, ID{}.String())
}
