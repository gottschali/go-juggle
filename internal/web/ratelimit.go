package web

import (
	"context"
	"crypto/sha256"
	"errors"
	"log"
	"net/http"
	"net/netip"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/danielgtaylor/huma/v2"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/limits"
	"github.com/gottschali/go-juggle/internal/service"
)

// ipLimiter allows each client address (or another key, such as the email of
// a login) a number of events per window, kept
// in memory (a restart forgets it, and several servers each count alone):
// enough to keep a script from filling the users table with guests, not a
// defence against a determined flood.
type ipLimiter struct {
	mu     sync.Mutex
	limit  int
	window time.Duration
	now    func() time.Time
	seen   map[string][]time.Time
	// evict makes room for a new key, once maxTracked are remembered, by
	// forgetting another instead of refusing the new one.
	evict bool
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
			if !l.evict {
				return l.window
			}
			for k := range l.seen { // whichever the map yields first
				delete(l.seen, k)
				break
			}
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

// undo takes back key's latest recorded attempt.
func (l *ipLimiter) undo(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if ts := l.seen[key]; len(ts) > 1 {
		l.seen[key] = ts[:len(ts)-1]
	} else {
		delete(l.seen, key)
	}
}

// cloudflareNets are the addresses Cloudflare's proxy connects from
// (https://www.cloudflare.com/ips/).
var cloudflareNets = func() []netip.Prefix {
	var nets []netip.Prefix
	for _, s := range []string{
		"173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18",
		"108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17",
		"162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
		"2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32", "2405:8100::/32",
		"2a06:98c0::/29", "2c0f:f248::/32",
	} {
		nets = append(nets, netip.MustParsePrefix(s))
	}
	return nets
}()

// forwardsForCloudflare reports whether Cf-Connecting-Ip can be believed from
// addr: Cloudflare itself, or a private address (a tunnel or container network
// in between). Anyone else could have made the header up.
func forwardsForCloudflare(addr netip.Addr) bool {
	return addr.IsPrivate() || addr.IsLoopback() ||
		slices.ContainsFunc(cloudflareNets, func(n netip.Prefix) bool { return n.Contains(addr) })
}

// clientIPFromRequest is the address a request came from, as the limits count
// it. The nearest proxy adds its peer as the last entry of X-Forwarded-For
// (the ones before it are whatever the client sent); without one the peer is
// the connection's. Behind Cloudflare that peer is an edge server shared by
// many visitors, and Cf-Connecting-Ip names the visitor. An IPv6 address
// counts as its /64, the least a single customer gets.
func clientIPFromRequest(header func(string) string, remoteAddr string) string {
	peer := remoteAddr
	if ap, err := netip.ParseAddrPort(remoteAddr); err == nil {
		peer = ap.Addr().String()
	}
	if fwd := header("X-Forwarded-For"); fwd != "" {
		peer = strings.TrimSpace(fwd[strings.LastIndex(fwd, ",")+1:])
	}
	addr, err := netip.ParseAddr(peer)
	if err != nil {
		return peer
	}
	addr = addr.Unmap()
	if forwardsForCloudflare(addr) {
		if visitor, err := netip.ParseAddr(header("Cf-Connecting-Ip")); err == nil {
			addr = visitor.Unmap()
		}
	}
	if addr.Is6() {
		return netip.PrefixFrom(addr.WithZone(""), 64).Masked().String()
	}
	return addr.String()
}

// clientIP is clientIPFromRequest for a huma request.
func clientIP(ctx huma.Context) string {
	return clientIPFromRequest(ctx.Header, ctx.RemoteAddr())
}

// withClientIP makes the client's address available to the handler, for
// limitedLogins.
func withClientIP(ctx huma.Context, next func(huma.Context)) {
	next(huma.WithValue(ctx, clientIPCtxKey, clientIP(ctx)))
}

// limitedLogins checks passwords through auth, limiting the failures from one
// address and those against one email. The routes that take a password share
// one, behind withClientIP.
type limitedLogins struct {
	auth            authService
	perIP, perEmail *ipLimiter
}

func newLimitedLogins(auth authService) *limitedLogins {
	l := &limitedLogins{
		auth:     auth,
		perIP:    newIPLimiter(limits.FailedLoginsPerIP, limits.FailedLoginWindow),
		perEmail: newIPLimiter(limits.FailedLoginsPerEmail, limits.FailedLoginWindow),
	}
	// Refusing new keys when full would let a flood of made-up emails lock
	// everyone out.
	l.perIP.evict, l.perEmail.evict = true, true
	return l
}

// Login is AuthService.Login, or a limits.RateError without checking the
// password. The refusal is the same whether or not the email has an account.
func (l *limitedLogins) Login(ctx context.Context, email, password string) (dbgen.User, string, error) {
	ip, _ := ctx.Value(clientIPCtxKey).(string)
	// Emails are case-insensitive (citext). Hashed, so a key has a fixed size.
	sum := sha256.Sum256([]byte(strings.ToLower(email)))
	account := string(sum[:])

	refused := func(scope string, capacity int, wait time.Duration) (dbgen.User, string, error) {
		return dbgen.User{}, "", limits.RateError{
			Action: "failed log-ins", Scope: scope, Capacity: capacity,
			Window: limits.FailedLoginWindow, RetryAfter: wait,
		}
	}
	// Counted before the check and taken back unless it fails, so attempts
	// sent all at once don't slip through together.
	if wait := l.perIP.retryAfter(ip); wait > 0 {
		return refused("from this network", limits.FailedLoginsPerIP, wait)
	}
	if wait := l.perEmail.retryAfter(account); wait > 0 {
		l.perIP.undo(ip)
		return refused("for this email", limits.FailedLoginsPerEmail, wait)
	}
	user, token, err := l.auth.Login(ctx, email, password)
	if !errors.Is(err, service.ErrInvalidCredentials) {
		l.perIP.undo(ip)
		l.perEmail.undo(account)
	}
	return user, token, err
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
		ip := clientIPFromRequest(r.Header.Get, r.RemoteAddr)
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
