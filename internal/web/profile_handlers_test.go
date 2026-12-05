package web

import (
	"bytes"
	"encoding/base64"
	"image"
	"image/jpeg"
	"net/http"
	"testing"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSessionCoordinatesRejectInvalidInput(t *testing.T) {
	api := newTestAPI(t, func(api huma.API) {
		registerProfileRoutes(api, nil, fakeAuth{})
	})

	invalidID := api.Put("/practice-sessions/not-a-uuid/coordinates", testSession, map[string]any{})
	assert.Equal(t, http.StatusUnprocessableEntity, invalidID.Code)
	assert.Contains(t, invalidID.Body.String(), "path.id")

	unpaired := api.Put("/practice-sessions/"+testTrick+"/coordinates", testSession, map[string]any{"latitude": 47.4})
	assert.Equal(t, http.StatusUnprocessableEntity, unpaired.Code)
	assert.Contains(t, unpaired.Body.String(), "Provide both latitude and longitude.")
}

func TestPublicHighlightsOmitPrivateReferences(t *testing.T) {
	stats := service.ProfileStats{Highlights: dbgen.AllTimeHighlightsRow{
		Period: 7, PeriodTrick: testUser, PeriodSession: testUser, PeriodLog: testUser,
	}}

	owner := toHighlights(stats, true)
	visitor := toHighlights(stats, false)
	assert.NotNil(t, owner.Period.TrickID)
	assert.NotNil(t, owner.Period.SessionID)
	assert.NotNil(t, owner.Period.LogID)
	assert.Nil(t, visitor.Period.TrickID)
	assert.Nil(t, visitor.Period.SessionID)
	assert.Nil(t, visitor.Period.LogID)
	assert.InDelta(t, owner.Period.Value, visitor.Period.Value, 0.000001)
}

func TestProfilePictureUsesCSPCompatibleJPEG(t *testing.T) {
	var picture bytes.Buffer
	require.NoError(t, jpeg.Encode(&picture, image.NewRGBA(image.Rect(0, 0, 2, 2)), nil))
	encoded := base64.StdEncoding.EncodeToString(picture.Bytes())

	assert.True(t, validProfilePicture(""))
	assert.True(t, validProfilePicture("data:image/jpeg;base64,"+encoded))
	assert.False(t, validProfilePicture("https://example.com/picture.jpg"))
	assert.False(t, validProfilePicture("data:image/svg+xml;base64,"+encoded))
	assert.False(t, validProfilePicture("data:image/jpeg;base64,AAAA"))
}
