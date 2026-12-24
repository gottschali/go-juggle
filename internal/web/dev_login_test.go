package web

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

var testDevAccounts = map[string]DevAccount{
	"admin":   {Email: "admin@example.com", Password: "adminpassword123"},
	"example": {Email: "dev@example.com", Password: "devpassword123"},
}

func switchAccount(h http.Handler, as, remote string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, devSwitchAccountPath, strings.NewReader(`{"as":"`+as+`"}`))
	req.RemoteAddr = remote
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestDevAccountSwitch(t *testing.T) {
	for _, tc := range []struct {
		as, call, token string
	}{
		{"admin", "Login admin@example.com", "token"},
		{"example", "Login dev@example.com", "token"},
		{"guest", "CreateGuest", "guest-token"},
	} {
		t.Run(tc.as, func(t *testing.T) {
			f := fakeAuthService{fakeAccount: &fakeAccount{}}
			mux := http.NewServeMux()
			registerDevAccountRoute(mux, f, testDevAccounts)
			rec := switchAccount(mux, tc.as, "127.0.0.1:5555")
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			assert.Equal(t, []string{tc.call}, f.calls)
			cookies := rec.Result().Cookies()
			require.Len(t, cookies, 1)
			assert.Equal(t, sessionCookieName, cookies[0].Name)
			assert.Equal(t, tc.token, cookies[0].Value)
		})
	}
}

func TestDevAccountSwitchRefuses(t *testing.T) {
	f := fakeAuthService{fakeAccount: &fakeAccount{}}
	mux := http.NewServeMux()
	registerDevAccountRoute(mux, f, testDevAccounts)
	assert.Equal(t, http.StatusBadRequest, switchAccount(mux, "nobody", "127.0.0.1:1").Code, "an account not seeded")
	assert.Equal(t, http.StatusForbidden, switchAccount(mux, "admin", "192.0.2.7:1").Code, "another machine")
	assert.Empty(t, f.calls, "no session started")
}

func TestDevAccountSwitchOnlyForDevelopment(t *testing.T) {
	// Without DevAccounts (GOJUGGLE_DEV unset) there is no such route.
	rec := switchAccount(NewHandler(Deps{}), "admin", "127.0.0.1:1")
	assert.NotEqual(t, http.StatusOK, rec.Code)
	assert.Empty(t, rec.Result().Cookies())
	// Nor with them but without a database to log in to.
	rec = switchAccount(NewHandler(Deps{DevAccounts: testDevAccounts}), "admin", "127.0.0.1:1")
	assert.NotEqual(t, http.StatusOK, rec.Code)
	assert.Empty(t, rec.Result().Cookies())
}
