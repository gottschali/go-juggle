package web

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// TestMergeGuestRoute checks a guest logging into an existing account keeps
// or drops what it made, and that only a guest may.
func TestMergeGuestRoute(t *testing.T) {
	body := func(keep bool) map[string]any {
		return map[string]any{"email": "a@example.com", "password": "correct horse battery", "keep": keep}
	}
	guest := "Cookie: session=guest"
	for _, tc := range []struct {
		name   string
		header string
		keep   bool
		status int
		calls  []string
	}{
		{"keeping what the guest made", guest, true, http.StatusOK, []string{"Login a@example.com", "Adopt"}},
		{"dropping it", guest, false, http.StatusOK, []string{"Login a@example.com", "Discard"}},
		{"an account is no guest", testSession, true, http.StatusConflict, nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := fakeAuthService{fakeAccount: &fakeAccount{}}
			api := newAuthAPI(t, f)
			resp := api.Post("/auth/merge-guest", tc.header, body(tc.keep))
			require.Equal(t, tc.status, resp.Code, "body: %s", resp.Body.String())
			assert.Equal(t, tc.calls, f.calls)
		})
	}
}
