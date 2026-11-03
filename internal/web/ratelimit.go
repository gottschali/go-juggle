package web

import (
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/danielgtaylor/huma/v2"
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

// allow records an event for ip and reports whether it is within the limit.
func (l *ipLimiter) allow(ip string) bool {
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
			return false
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
		return false
	}
	l.seen[ip] = append(recent, now)
	return true
}

// clientIP is the address a request came from: the last entry of
// X-Forwarded-For (the one the nearest proxy added; the ones before it are
// whatever the client sent), else the connection's.
func clientIP(ctx huma.Context) string {
	if fwd := ctx.Header("X-Forwarded-For"); fwd != "" {
		parts := strings.Split(fwd, ",")
		return strings.TrimSpace(parts[len(parts)-1])
	}
	host, _, err := net.SplitHostPort(ctx.RemoteAddr())
	if err != nil {
		return ctx.RemoteAddr()
	}
	return host
}

// rateLimited is an operation middleware answering 429 beyond the limit.
// Besides each address's own limit, `all` caps the whole server, since an
// address can be made up when no proxy sets it.
func rateLimited(api huma.API, l, all *ipLimiter) huma.Middlewares {
	return huma.Middlewares{func(ctx huma.Context, next func(huma.Context)) {
		if !l.allow(clientIP(ctx)) || !all.allow("*") {
			_ = huma.WriteErr(api, ctx, http.StatusTooManyRequests, "too many requests, try again later")
			return
		}
		next(ctx)
	}}
}
