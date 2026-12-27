package web

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/limits"
	"github.com/gottschali/go-juggle/internal/service"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestIPLimiter(t *testing.T) {
	now := time.Date(2026, 11, 3, 12, 0, 0, 0, time.UTC)
	l := newIPLimiter(2, time.Hour)
	l.now = func() time.Time { return now }

	assert.Zero(t, l.retryAfter("1.1.1.1"))
	assert.Zero(t, l.retryAfter("1.1.1.1"))
	assert.Equal(t, time.Hour, l.retryAfter("1.1.1.1"), "the third in the window is refused")
	assert.Zero(t, l.retryAfter("2.2.2.2"), "another address has its own count")

	now = now.Add(61 * time.Minute)
	assert.Zero(t, l.retryAfter("1.1.1.1"), "the window passes")
}

func TestIPLimiter_RefusesNewAddressesWhenFull(t *testing.T) {
	l := newIPLimiter(1, time.Hour)
	for i := range maxTracked {
		require.Zero(t, l.retryAfter(strconv.Itoa(i)))
	}
	assert.Equal(t, time.Hour, l.retryAfter("one more"), "a flood of made-up addresses is refused, not remembered")
	assert.Positive(t, l.retryAfter("0"), "a known address stays limited")
}

func TestNetworkRateLimitExplainsRefusal(t *testing.T) {
	_, api := humatest.New(t, huma.DefaultConfig("test", "1"))
	rule := limits.VisitorFeedback
	rule.PerIP = 1
	huma.Register(api, huma.Operation{OperationID: "feedback", Method: http.MethodPost, Path: "/feedback", Middlewares: networkRateLimit(api, rule)}, func(context.Context, *struct{}) (*struct{}, error) { return &struct{}{}, nil })
	require.Equal(t, http.StatusNoContent, api.Post("/feedback").Code)
	denied := api.Post("/feedback")
	require.Equal(t, http.StatusTooManyRequests, denied.Code)
	assert.Contains(t, denied.Body.String(), "sending feedback")
	assert.Contains(t, denied.Body.String(), "from this network")
	seconds, err := strconv.Atoi(denied.Header().Get("Retry-After"))
	require.NoError(t, err)
	assert.Positive(t, seconds)
}

func TestClientIPFromRequest(t *testing.T) {
	for _, tc := range []struct{ name, fwd, cf, remote, want string }{
		{name: "a direct connection", remote: "203.0.113.7:4000", want: "203.0.113.7"},
		{name: "a direct IPv6 connection counts its /64", remote: "[2001:db8:1:2:3::4]:4000", want: "2001:db8:1:2::/64"},
		{name: "the proxy's own entry, not the client's", fwd: "1.2.3.4, 203.0.113.7", remote: "10.0.0.2:4000", want: "203.0.113.7"},
		{name: "behind Cloudflare, the visitor", fwd: "172.68.1.1", cf: "203.0.113.7", remote: "10.0.0.2:4000", want: "203.0.113.7"},
		{name: "behind Cloudflare over IPv6", fwd: "2400:cb00::1", cf: "2001:db8:1:2:3::4", remote: "10.0.0.2:4000", want: "2001:db8:1:2::/64"},
		{name: "behind a tunnel on a private network", fwd: "172.18.0.5", cf: "203.0.113.7", remote: "10.0.0.2:4000", want: "203.0.113.7"},
		{name: "a Cloudflare header from someone else", fwd: "198.51.100.9", cf: "203.0.113.7", remote: "10.0.0.2:4000", want: "198.51.100.9"},
		{name: "Cloudflare without the header", fwd: "172.68.1.1", remote: "10.0.0.2:4000", want: "172.68.1.1"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			h := http.Header{"X-Forwarded-For": {tc.fwd}, "Cf-Connecting-Ip": {tc.cf}}
			assert.Equal(t, tc.want, clientIPFromRequest(h.Get, tc.remote))
		})
	}
}

func TestIPLimiter_EvictsWhenFull(t *testing.T) {
	l := newIPLimiter(1, time.Hour)
	l.evict = true
	for i := range maxTracked + 5 {
		require.Zero(t, l.retryAfter(strconv.Itoa(i)))
	}
	assert.Len(t, l.seen, maxTracked)
}

// loginFrom tries a password for email from an address.
func loginFrom(l *limitedLogins, ip, email string) error {
	_, _, err := l.Login(context.WithValue(context.Background(), clientIPCtxKey, ip), email, "a password")
	return err
}

// newTestLogins is limitedLogins on a clock the test moves, whose log-ins
// fail with *answer.
func newTestLogins() (l *limitedLogins, now *time.Time, answer *error) {
	now, answer = new(time.Time), new(error)
	*now, *answer = time.Date(2026, 11, 3, 12, 0, 0, 0, time.UTC), service.ErrInvalidCredentials
	l = newLimitedLogins(loginAnswer{answer: answer})
	clock := func() time.Time { return *now }
	l.perIP.now, l.perEmail.now = clock, clock
	return l, now, answer
}

type loginAnswer struct {
	authService
	answer *error
}

func (f loginAnswer) Login(context.Context, string, string) (dbgen.User, string, error) {
	return dbgen.User{}, "", *f.answer
}

func TestLimitedLogins_PerEmail(t *testing.T) {
	l, now, answer := newTestLogins()
	for i := range limits.FailedLoginsPerEmail {
		require.ErrorIs(t, loginFrom(l, strconv.Itoa(i), "a@example.com"), service.ErrInvalidCredentials)
	}
	var rate limits.RateError
	require.ErrorAs(t, loginFrom(l, "another address", "A@Example.com"), &rate, "whatever the address and the case")
	assert.Equal(t, limits.FailedLoginWindow, rate.RetryAfter)
	require.ErrorIs(t, loginFrom(l, "0", "b@example.com"), service.ErrInvalidCredentials, "another email has its own count")

	*answer = nil
	require.ErrorAs(t, loginFrom(l, "0", "a@example.com"), &rate, "the right password is not checked either")
	*now = now.Add(limits.FailedLoginWindow)
	require.NoError(t, loginFrom(l, "0", "a@example.com"), "the window passes")
}

func TestLimitedLogins_PerIP(t *testing.T) {
	l, now, _ := newTestLogins()
	for i := range limits.FailedLoginsPerIP {
		require.ErrorIs(t, loginFrom(l, "1.1.1.1", strconv.Itoa(i)), service.ErrInvalidCredentials)
	}
	var rate limits.RateError
	require.ErrorAs(t, loginFrom(l, "1.1.1.1", "a@example.com"), &rate)
	require.ErrorIs(t, loginFrom(l, "2.2.2.2", "a@example.com"), service.ErrInvalidCredentials, "another address has its own count")
	*now = now.Add(limits.FailedLoginWindow)
	require.ErrorIs(t, loginFrom(l, "1.1.1.1", "a@example.com"), service.ErrInvalidCredentials, "the window passes")
}

func TestLimitedLogins_OnlyFailuresCount(t *testing.T) {
	l, _, answer := newTestLogins()
	for _, other := range []error{nil, service.ErrBanned, errBoom} {
		*answer = other
		for range limits.FailedLoginsPerIP + 1 {
			require.ErrorIs(t, loginFrom(l, "1.1.1.1", "a@example.com"), other)
		}
	}
	// A success in between does not clear the failures.
	for i := range limits.FailedLoginsPerEmail {
		*answer = service.ErrInvalidCredentials
		require.ErrorIs(t, loginFrom(l, "1.1.1.1", "a@example.com"), service.ErrInvalidCredentials)
		if i < limits.FailedLoginsPerEmail-1 {
			*answer = nil
			require.NoError(t, loginFrom(l, "1.1.1.1", "a@example.com"))
		}
	}
	require.ErrorAs(t, loginFrom(l, "1.1.1.1", "a@example.com"), new(limits.RateError))
}

// TestAuthRateLimits checks the routes are behind the limits, and that those
// doing the same thing share a budget.
func TestAuthRateLimits(t *testing.T) {
	const guest = "Cookie: session=guest"
	refused := func(t *testing.T, resp *httptest.ResponseRecorder) {
		t.Helper()
		require.Equal(t, http.StatusTooManyRequests, resp.Code, "body: %s", resp.Body.String())
		seconds, err := strconv.Atoi(resp.Header().Get("Retry-After"))
		require.NoError(t, err)
		assert.Positive(t, seconds)
	}

	t.Run("logging in", func(t *testing.T) {
		api := newAuthAPI(t, fakeAuthService{fakeAccount: &fakeAccount{}, loginErr: service.ErrInvalidCredentials})
		body := map[string]any{"email": "a@example.com", "password": "wrong", "keep": true}
		login := map[string]any{"email": "a@example.com", "password": "wrong"}
		for i := range limits.FailedLoginsPerEmail {
			from := "X-Forwarded-For: 203.0.113." + strconv.Itoa(i)
			if i%2 == 0 {
				require.Equal(t, http.StatusUnauthorized, api.Post("/auth/login", from, login).Code)
			} else {
				require.Equal(t, http.StatusUnauthorized, api.Post("/auth/merge-guest", from, guest, body).Code)
			}
		}
		refused(t, api.Post("/auth/login", login))
		refused(t, api.Post("/auth/merge-guest", guest, body))
	})

	t.Run("logging in from one address", func(t *testing.T) {
		api := newAuthAPI(t, fakeAuthService{fakeAccount: &fakeAccount{}, loginErr: service.ErrInvalidCredentials})
		from := "X-Forwarded-For: 203.0.113.7"
		login := func(i int) map[string]any {
			return map[string]any{"email": strconv.Itoa(i) + "@example.com", "password": "wrong"}
		}
		for i := range limits.FailedLoginsPerIP {
			require.Equal(t, http.StatusUnauthorized, api.Post("/auth/login", from, login(i)).Code)
		}
		refused(t, api.Post("/auth/login", from, login(-1)))
		assert.Equal(t, http.StatusUnauthorized, api.Post("/auth/login", "X-Forwarded-For: 203.0.113.8", login(-1)).Code)
	})

	t.Run("registering", func(t *testing.T) {
		api := newAuthAPI(t, fakeAuthService{fakeAccount: &fakeAccount{}})
		body := map[string]any{"email": "a@example.com", "username": "alice", "password": "correct horse battery"}
		from := "X-Forwarded-For: 203.0.113.7"
		for i := range limits.Registration.PerIP {
			if i%2 == 0 {
				require.Equal(t, http.StatusOK, api.Post("/auth/register", from, body).Code)
			} else {
				require.Equal(t, http.StatusOK, api.Post("/auth/upgrade", from, guest, body).Code)
			}
		}
		refused(t, api.Post("/auth/register", from, body))
		refused(t, api.Post("/auth/upgrade", from, guest, body))
		assert.Equal(t, http.StatusOK, api.Post("/auth/register", "X-Forwarded-For: 203.0.113.8", body).Code)
	})
}
