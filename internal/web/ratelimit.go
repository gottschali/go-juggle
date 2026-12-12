package web

import (
	"log"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/gottschali/go-juggle/internal/limits"
)

// ipLimiter allows each client address a number of events per window, kept
// in memory (a restart forgets it, and several servers each count alone):
// enough to keep a script from filling the users table with guests, not a
// defence against a determined flood.
type ipLimiter struct {
	mu     sync.Mutex
	limit  int
	window time.Duration
	now    func() time.Time
	seen   map[string][]time.Time
}

func newIPLimiter(limit int, window time.Duration) *ipLimiter {
	return &ipLimiter{limit: limit, window: window, now: time.Now, seen: map[string][]time.Time{}}
}

// maxTracked bounds the addresses remembered. Past it, once the quiet ones are
// forgotten, a new address is refused: failing closed beats growing forever
// under a flood of made-up addresses.
const maxTracked = 10_000

// retryAfter records an allowed attempt, or returns the wait if refused.
func (l *ipLimiter) retryAfter(ip string) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	if _, known := l.seen[ip]; !known && len(l.seen) >= maxTracked {
		for k, ts := range l.seen {
			if len(ts) == 0 || now.Sub(ts[len(ts)-1]) >= l.window {
				delete(l.seen, k)
			}
		}
		if len(l.seen) >= maxTracked {
			return l.window
		}
	}
	recent := l.seen[ip][:0]
	for _, t := range l.seen[ip] {
		if now.Sub(t) < l.window {
			recent = append(recent, t)
		}
	}
	if len(recent) >= l.limit {
		l.seen[ip] = recent
		return recent[0].Add(l.window).Sub(now)
	}
	l.seen[ip] = append(recent, now)
	return 0
}

// clientIPFromRequest extracts the client address from X-Forwarded-For (its
// last entry, added by the nearest proxy) or falls back to remoteAddr.
func clientIPFromRequest(fwd, remoteAddr string) string {
	if fwd != "" {
		parts := strings.Split(fwd, ",")
		return strings.TrimSpace(parts[len(parts)-1])
	}
	host, _, err := net.SplitHostPort(remoteAddr)
	if err != nil {
		return remoteAddr
	}
	return host
}

// clientIP is the address a request came from: the last entry of
// X-Forwarded-For (the one the nearest proxy added; the ones before it are
// whatever the client sent), else the connection's.
func clientIP(ctx huma.Context) string {
	return clientIPFromRequest(ctx.Header("X-Forwarded-For"), ctx.RemoteAddr())
}

// networkRateLimit applies the policy for callers without a regular account.
// Each action has its own budgets. A signed-in guest needs no new guest account.
func networkRateLimit(api huma.API, rule limits.NetworkRule) huma.Middlewares {
	perIP, all := newIPLimiter(rule.PerIP, rule.Window), newIPLimiter(rule.PerServer, rule.Window)
	return huma.Middlewares{func(ctx huma.Context, next func(huma.Context)) {
		if user, ok := UserFromContext(ctx.Context()); ok && (!rule.IncludeGuests || !user.IsGuest) {
			next(ctx)
			return
		}
		wait := perIP.retryAfter(clientIP(ctx))
		capacity, scope := rule.PerIP, "from this network"
		if wait == 0 {
			wait = all.retryAfter("*")
			capacity, scope = rule.PerServer, "across the server"
		}
		if wait > 0 {
			err := limits.RateError{Action: rule.Action, Scope: scope, Capacity: capacity, Window: rule.Window, RetryAfter: wait}
			log.Printf("rate limit reached: %s (%s)", rule.Action, scope)
			ctx.SetHeader("Retry-After", retrySeconds(wait))
			_ = huma.WriteErr(api, ctx, http.StatusTooManyRequests, err.Error())
			return
		}
		next(ctx)
	}}
}

func retrySeconds(wait time.Duration) string {
	return strconv.FormatInt(int64((wait+time.Second-1)/time.Second), 10)
}

// rateLimitHTTP wraps a standard http.Handler with per-IP and global rate
// limits, returning 429 Too Many Requests when either bucket is exhausted.
func rateLimitHTTP(l, all *ipLimiter, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ip := clientIPFromRequest(r.Header.Get("X-Forwarded-For"), r.RemoteAddr)
		wait := l.retryAfter(ip)
		if wait == 0 {
			wait = all.retryAfter("*")
		}
		if wait > 0 {
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Retry-After", retrySeconds(wait))
			w.WriteHeader(http.StatusTooManyRequests)
			_, _ = w.Write([]byte(`{"error":"too many requests, try again later"}`))
			return
		}
		next.ServeHTTP(w, r)
	})
}
