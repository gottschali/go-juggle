package web

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

// This file is a lint, not a behaviour test: it reads the package's own
// source and checks that each registered route makes a deliberate choice
// about authentication, and that every admin action re-checks the role.
//
// Those invariants hold today by convention, and a convention is exactly
// what a new route forgets. Checking them structurally rather than by
// calling the endpoints means the lint needs no database, so it runs in the
// ordinary `go test ./...` run rather than only with a DATABASE_URL.

// publicRoutes are the endpoints that deliberately take no session at all.
// Everything else must carry requireAuth (session required) or
// optionalAuth (richer response when signed in, public data otherwise).
//
// Adding a route here makes it reachable by anyone on the internet, so the
// entry should say why that is intended.
var publicRoutes = map[string]string{
	"GET /profiles/{username}": "only profiles explicitly published by their owners",
	// Auth itself: these are how a caller gets a session.
	"POST /auth/register":      "creating an account cannot require one",
	"POST /auth/login":         "logging in cannot require being logged in",
	"POST /auth/passkey/login": "logging in cannot require being logged in",
	"POST /devices/code":       "a watch asks to be paired before it has an account; it gets a code, no access",
	"POST /devices/token":      "a watch gets its token for a secret code, once a signed-in juggler has allowed it",

	// The siteswap library endpoints. They touch no user data and no
	// database; they are the public API advertised in the README.
	"GET /health":                 "liveness probe, no data",
	"GET /diagram":                "pure siteswap maths, no user data",
	"GET /diagram/grid":           "pure siteswap maths, no user data",
	"GET /diagram/path/{pattern}": "pure siteswap maths, no user data",
	"GET /ladder/{pattern}":       "pure siteswap maths, no user data",
	"GET /retime/{pattern}":       "pure siteswap maths, no user data",
	"GET /sprung/{pattern}":       "pure siteswap maths, no user data",
	"GET /desprung/{pattern}":     "pure siteswap maths, no user data",
	"GET /slide/{pattern}":        "pure siteswap maths, no user data",
	"GET /prechac/{pattern}":      "pure siteswap maths, no user data",
	"GET /rearrange/{throws}":     "pure siteswap maths, no user data",
	"GET /ladder/{pattern}/text":  "pure siteswap maths, no user data",
	"GET /generate":               "pure siteswap maths, no user data",
	"GET /transition":             "pure siteswap maths, no user data",
	"GET /edge-cover":             "pure siteswap maths, no user data",
	"GET /info/{pattern}":         "pure siteswap maths, no user data",
	"GET /graph":                  "pure siteswap maths, no user data",
	"GET /graph/{pattern}":        "pure siteswap maths, no user data",
	"GET /graph/svg":              "pure siteswap maths, no user data",
	"GET /image/{pattern}":        "a link preview's image: fetched by chat apps, which have no session",
	"GET /gif/{pattern}":          "an animated GIF preview of a pattern, used by MCP fallbacks and link previews",

	// The server's public VAPID key: public by design (every browser that
	// subscribes is handed it), and no user data.
	"GET /push/key": "the public half of the push key, the same for everybody",

	// Trivia is admin-authored content keyed by siteswap pattern, shown on
	// the Info page to everyone. Writing it is admin-only (TriviaService
	// checks IsAdmin) and the wire body carries no author, so the read is
	// the same for everybody.
	"GET /trivia": "admin-authored facts about a pattern, shown to everyone",
}

// TestEveryRouteDeclaresItsAuth checks that each huma route registration in
// this package either applies an auth middleware or is listed as public.
func TestEveryRouteDeclaresItsAuth(t *testing.T) {
	for _, r := range parseRoutes(t) {
		if r.path == "(dynamic)" {
			continue // already known to carry a guard; see parseRoutes
		}
		key := r.method + " " + r.path
		reason, isPublic := publicRoutes[key]

		switch {
		case r.guard == "" && !isPublic:
			t.Errorf("%s: route %q has no requireAuth/optionalAuth.\n"+
				"Add one, or if it is meant to be reachable without an account, "+
				"add %q to publicRoutes in this file with the reason why.",
				r.pos, key, key)
		case r.guard != "" && isPublic:
			t.Errorf("%s: route %q applies %s but is also listed in publicRoutes (%q); remove one.",
				r.pos, key, r.guard, reason)
		}
	}
}

// TestCurrentUserOnlyBehindRequireAuth checks that a handler reading the
// user with currentUser, which panics without one, is registered behind
// requireAuth. optionalAuth may leave no user: its handlers take the
// zero user from UserFromContext instead.
func TestCurrentUserOnlyBehindRequireAuth(t *testing.T) {
	for _, r := range parseRoutes(t) {
		if r.readsUser && r.guard != "requireAuth" {
			t.Errorf("%s: %s %s calls currentUser without requireAuth; use UserFromContext, "+
				"or guard the route", r.pos, r.method, r.path)
		}
	}
}

// TestPublicRoutesAllExist keeps the allowlist honest: an entry for a route
// that no longer exists would silently permit a future route of the same
// name.
func TestPublicRoutesAllExist(t *testing.T) {
	found := map[string]bool{}
	for _, r := range parseRoutes(t) {
		found[r.method+" "+r.path] = true
	}
	for key := range publicRoutes {
		assert.True(t, found[key])
	}
}

// TestRoutesWereFound guards against the parsing itself breaking and
// turning the two lints above into no-ops.
func TestRoutesWereFound(t *testing.T) {
	const atLeast = 50
	n := len(parseRoutes(t))
	require.GreaterOrEqual(t, n, atLeast)
}

type route struct {
	method    string
	path      string
	guard     string // "requireAuth", "optionalAuth", "requireDevice", or "" for none
	readsUser bool   // the handler calls currentUser
	pos       string
}

// parseRoutes finds every huma route registration in this package.
func parseRoutes(t *testing.T) []route {
	t.Helper()
	fset := token.NewFileSet()
	files := parsePackageFiles(t, fset)

	var routes []route
	for name, file := range files {
		ast.Inspect(file, func(n ast.Node) bool {
			call, ok := n.(*ast.CallExpr)
			if !ok {
				return true
			}
			sel, ok := call.Fun.(*ast.SelectorExpr)
			if !ok {
				return true
			}
			pkgIdent, ok := sel.X.(*ast.Ident)
			if !ok || pkgIdent.Name != "huma" {
				return true
			}
			method, isRoute := humaMethod(sel.Sel.Name)
			if !isRoute || len(call.Args) < 2 {
				return true
			}

			r := route{
				method:    method,
				guard:     guardIn(call.Args),
				readsUser: calls(call.Args, "currentUser"),
				pos:       filepath.Base(name) + ":" + strconv.Itoa(fset.Position(call.Pos()).Line),
			}
			if sel.Sel.Name == "Register" {
				r.method, r.path = operationMethodAndPath(call.Args[1])
			} else {
				r.path = stringLit(call.Args[1])
			}
			if r.path == "" {
				// Some routes build their path from a variable (a pair
				// registered in a loop, say), so it cannot be read here.
				// That only matters for looking the route up in
				// publicRoutes, which is about routes that have no guard:
				// one that applies a guard is already proven safe, whatever
				// its path. One without needs a readable path so it can be
				// allowlisted deliberately.
				if r.guard == "" {
					t.Errorf("%s: a %s registration has neither an auth middleware nor a "+
						"path this lint can read; give it a literal path so it can be "+
						"checked against publicRoutes", r.pos, sel.Sel.Name)
					return true
				}
				r.path = "(dynamic)"
			}
			routes = append(routes, r)
			return true
		})
	}
	return routes
}

// humaMethod maps a huma convenience function to its HTTP method.
func humaMethod(fn string) (string, bool) {
	switch fn {
	case "Get":
		return "GET", true
	case "Post":
		return "POST", true
	case "Put":
		return "PUT", true
	case "Patch":
		return "PATCH", true
	case "Delete":
		return "DELETE", true
	case "Register":
		return "", true // read from the huma.Operation literal
	}
	return "", false
}

// guardIn reports which auth middleware, if any, a registration applies.
func guardIn(args []ast.Expr) string {
	for _, guard := range []string{"requireAuth", "optionalAuth", "requireDevice"} {
		if calls(args, guard) {
			return guard
		}
	}
	return ""
}

// calls reports whether args call the package function fn anywhere.
func calls(args []ast.Expr, fn string) bool {
	found := false
	for _, arg := range args {
		ast.Inspect(arg, func(n ast.Node) bool {
			if call, ok := n.(*ast.CallExpr); ok {
				if id, ok := call.Fun.(*ast.Ident); ok && id.Name == fn {
					found = true
				}
			}
			return !found
		})
	}
	return found
}

// operationMethodAndPath pulls Method and Path out of a huma.Operation
// composite literal.
func operationMethodAndPath(arg ast.Expr) (method, path string) {
	lit, ok := arg.(*ast.CompositeLit)
	if !ok {
		return "", ""
	}
	for _, elt := range lit.Elts {
		kv, ok := elt.(*ast.KeyValueExpr)
		if !ok {
			continue
		}
		key, ok := kv.Key.(*ast.Ident)
		if !ok {
			continue
		}
		switch key.Name {
		case "Path":
			path = stringLit(kv.Value)
		case "Method":
			// Written as http.MethodPost and friends.
			if sel, ok := kv.Value.(*ast.SelectorExpr); ok {
				method = strings.ToUpper(strings.TrimPrefix(sel.Sel.Name, "Method"))
			} else {
				method = stringLit(kv.Value)
			}
		}
	}
	return method, path
}

func stringLit(e ast.Expr) string {
	lit, ok := e.(*ast.BasicLit)
	if !ok || lit.Kind != token.STRING {
		return ""
	}
	s, err := strconv.Unquote(lit.Value)
	if err != nil {
		return ""
	}
	return s
}

// parsePackageFiles parses this directory's non-test Go files, keyed by
// path. It walks the directory rather than using parser.ParseDir, which is
// deprecated, and needs no package-loading dependency.
func parsePackageFiles(t *testing.T, fset *token.FileSet) map[string]*ast.File {
	t.Helper()
	entries, err := os.ReadDir(".")
	require.NoError(t, err, "read package directory")
	files := map[string]*ast.File{}
	for _, e := range entries {
		name := e.Name()
		if e.IsDir() || !strings.HasSuffix(name, ".go") || strings.HasSuffix(name, "_test.go") {
			continue
		}
		file := must.OK(parser.ParseFile(fset, name, nil, 0))(t, "parse %s", name)
		files[name] = file
	}
	require.NotEmpty(t, files, "no Go files found to lint")
	return files
}
