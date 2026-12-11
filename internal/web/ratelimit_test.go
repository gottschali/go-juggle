package web

import (
	"context"
	"net/http"
	"strconv"
	"testing"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
	"github.com/gottschali/go-juggle/internal/limits"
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
