package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/spf13/cobra"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/web"
)

// The tests here keep the CLI and the API in step (#52): every siteswap
// operation of the API has a command, every command an operation, every
// query parameter a flag, and a command's --json prints what the API
// answers with.

// apiOnly are the siteswap operations the CLI leaves out on purpose.
var apiOnly = map[string]string{
	"get-diagram-grid":  "the cells the web app draws its interactive table from; diagram prints the table",
	"get-diagram-path":  "the cells a pattern lights up in the web app's table",
	"get-graph-svg":     "graphviz's layout of states graph's DOT, which the CLI leaves to dot -Tsvg",
	"get-pattern-image": "the image of a link preview",
	"get-pattern-gif":   "an animated image for MCP clients that cannot run the player",
}

// cliOnly are the commands with no API operation, on purpose.
var cliOnly = map[string]string{}

// operation is the part of an OpenAPI operation these tests look at.
type operation struct {
	OperationID string   `json:"operationId"`
	Tags        []string `json:"tags"`
	Parameters  []struct {
		Name string `json:"name"`
		In   string `json:"in"`
	} `json:"parameters"`
}

type spec struct {
	operations map[string]operation
	paths      map[string]string // operation ID to its path
}

var (
	specOnce sync.Once
	theSpec  spec
	server   *httptest.Server
)

// apiSpec is the spec of the whole API, its database-backed routes
// included, as cmd/openapi makes it: building it never runs a query.
func apiSpec(t *testing.T) spec {
	t.Helper()
	specOnce.Do(func() {
		server = httptest.NewServer(web.NewHandler(web.Deps{Queries: dbgen.New(nil)}))
		resp, err := http.Get(server.URL + "/api/v1/openapi.json")
		require.NoError(t, err)
		defer func() { _ = resp.Body.Close() }()
		var doc struct {
			Paths map[string]map[string]operation `json:"paths"`
		}
		require.NoError(t, json.NewDecoder(resp.Body).Decode(&doc))
		theSpec = spec{operations: map[string]operation{}, paths: map[string]string{}}
		for path, methods := range doc.Paths {
			for _, op := range methods {
				theSpec.operations[op.OperationID] = op
				theSpec.paths[op.OperationID] = path
			}
		}
	})
	require.NotEmpty(t, theSpec.operations)
	return theSpec
}

// runnable is every command of the tree that does something.
func runnable(cmd *cobra.Command) []*cobra.Command {
	var out []*cobra.Command
	if cmd.Runnable() && cmd.HasParent() {
		out = append(out, cmd)
	}
	for _, c := range cmd.Commands() {
		out = append(out, runnable(c)...)
	}
	return out
}

func operationsOf(cmd *cobra.Command) []string {
	if cmd.Annotations[annotationAPI] == "" {
		return nil
	}
	return strings.Split(cmd.Annotations[annotationAPI], ",")
}

// flagFor is the flag of cmd that a query parameter maps to, or "args".
func flagFor(cmd *cobra.Command, param string) string {
	for pair := range strings.SplitSeq(cmd.Annotations[annotationParams], ",") {
		if p, flag, ok := strings.Cut(pair, "="); ok && p == param {
			return flag
		}
	}
	return strings.ReplaceAll(param, "_", "-")
}

func TestEveryCommandMirrorsAnOperation(t *testing.T) {
	s := apiSpec(t)
	for _, cmd := range runnable(newRootCmd()) {
		ops := operationsOf(cmd)
		if _, ok := cliOnly[cmd.CommandPath()]; ok {
			assert.Empty(t, ops, "%s is in cliOnly but mirrors %v", cmd.CommandPath(), ops)
			continue
		}
		if !assert.NotEmpty(t, ops, "%s mirrors no API operation: annotate it with mirrors(...), "+
			"or add it to cliOnly with the reason why", cmd.CommandPath()) {
			continue
		}
		for _, id := range ops {
			_, ok := s.operations[id]
			assert.True(t, ok, "%s mirrors %q, which the API does not have", cmd.CommandPath(), id)
		}
	}
}

func TestEverySiteswapOperationHasACommand(t *testing.T) {
	s := apiSpec(t)
	claimed := map[string]string{}
	for _, cmd := range runnable(newRootCmd()) {
		for _, id := range operationsOf(cmd) {
			claimed[id] = cmd.CommandPath()
		}
	}
	for id, op := range s.operations {
		if !slices.Contains(op.Tags, "Siteswap") {
			continue
		}
		_, skipped := apiOnly[id]
		cmd, ok := claimed[id]
		switch {
		case skipped && ok:
			t.Errorf("%s is in apiOnly but %s mirrors it", id, cmd)
		case !skipped && !ok:
			t.Errorf("no command mirrors the siteswap operation %s (%s): add one, "+
				"or add it to apiOnly with the reason why", id, s.paths[id])
		}
	}
	for id := range apiOnly {
		_, ok := s.operations[id]
		assert.True(t, ok, "apiOnly names %s, which the API does not have", id)
	}
}

func TestEveryParameterHasAFlag(t *testing.T) {
	s := apiSpec(t)
	for _, cmd := range runnable(newRootCmd()) {
		for _, id := range operationsOf(cmd) {
			for _, p := range s.operations[id].Parameters {
				if p.In != "query" && p.In != "path" {
					continue
				}
				flag := flagFor(cmd, p.Name)
				if flag == "-" {
					continue
				}
				if p.In == "path" || flag == "args" {
					assert.NotNil(t, cmd.Args, "%s takes %s %s as an argument", cmd.CommandPath(), id, p.Name)
					continue
				}
				assert.NotNil(t, cmd.Flags().Lookup(flag),
					"%s has no --%s for %s's parameter %s: add the flag, or map the parameter "+
						"to the flag it is in the command's api-params annotation",
					cmd.CommandPath(), flag, id, p.Name)
			}
		}
	}
}

// runCLI runs the CLI with args and returns what it printed.
func runCLI(t *testing.T, args ...string) []byte {
	t.Helper()
	root := newRootCmd()
	var out bytes.Buffer
	root.SetOut(&out)
	root.SetErr(io.Discard)
	root.SetArgs(args)
	require.NoError(t, root.Execute(), "siteswap-cli %s", strings.Join(args, " "))
	return out.Bytes()
}

// getAPI fetches path from the API and returns its body.
func getAPI(t *testing.T, path string) []byte {
	t.Helper()
	apiSpec(t)
	resp, err := http.Get(server.URL + "/api/v1" + path)
	require.NoError(t, err)
	defer func() { _ = resp.Body.Close() }()
	body, err := io.ReadAll(resp.Body)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode, "GET %s: %s", path, body)
	return body
}

// decode reads a JSON body, leaving out the $schema link huma adds.
func decode(t *testing.T, b []byte) any {
	t.Helper()
	var v any
	require.NoError(t, json.Unmarshal(b, &v), "%s", b)
	if m, ok := v.(map[string]any); ok {
		delete(m, "$schema")
	}
	return v
}

func TestJSONIsWhatTheAPIAnswers(t *testing.T) {
	for _, tc := range []struct {
		cli  string // split at spaces
		path string
	}{
		{"info 531 --json", "/info/531"},
		{"info (4,2x)* --json", "/info/(4,2x)*"},
		{"info 54 --json", "/info/54"},
		{"diagram -n 3 -H 5 --json", "/diagram?props=3&height=5"},
		{"ladder 531 --repeat full --json", "/ladder/531?repeat=full"},
		{"ladder 441 --beats 7 --json", "/ladder/441?beats=7"},
		{
			"generate -n 3 -H -6 -p 3 --exclude 1 --must 6 --sort notation=desc --json",
			"/generate?props=3&height=-6&period=3&exclude_heights=1&must_heights=6&sorters=notation=desc&limit=100000",
		},
		{"generate -n 3 -H -4 -p 1-2 --sync --json", "/generate?props=3&height=-4&period=1-2&filter=sync=only&limit=100000"},
		{"retime (8,c)(0,0)(8,0)(0,c)(8,0)(0,0) --rhythm 3:2 --json", "/retime/(8,c)(0,0)(8,0)(0,c)(8,0)(0,0)?rhythm=3:2"},
		{"slide 51 --json", "/slide/51"},
		{"sprung 423 --json", "/sprung/423"},
		{"sprung 423 --filler 4 --json", "/sprung/423?filler=4"},
		{"desprung (8,4)(4,4)(6x,4)* --filler 4 --json", "/desprung/(8,4)(4,4)(6x,4)*?filler=4"},
		{"transition 531 441 --json", "/transition?patterns=531,441"},
		{"transition 531 51 --one-way --json", "/transition?patterns=531,51&one_way=true"},
		{"edge-cover -n 3 -H 5 --json", "/edge-cover?props=3&height=5"},
		{"edge-cover -n 3 -H 4 -m 2 --open --json", "/edge-cover?props=3&height=4&multiplex=2&open=true"},
		{"states graph -n 3 -H 5 --json", "/graph?props=3&height=5"},
		{"states graph -n 2 -H 4 --sync --json", "/graph?props=2&height=4&sync=true"},
		{"states graph 741 --compress --json", "/graph/741?compress=true"},
	} {
		t.Run(tc.cli, func(t *testing.T) {
			assert.Equal(t, decode(t, getAPI(t, tc.path)), decode(t, runCLI(t, strings.Fields(tc.cli)...)))
		})
	}
}

// TestTextIsWhatTheAPIAnswers is TestJSONIsWhatTheAPIAnswers for the one
// operation that answers with text.
func TestTextIsWhatTheAPIAnswers(t *testing.T) {
	t.Setenv("NO_COLOR", "1")
	cli := string(runCLI(t, "ladder", "531", "--repeat", "2", "--hands", "1"))
	api := string(getAPI(t, "/ladder/531/text?repeat=2&hands=1"))
	assert.True(t, strings.HasSuffix(cli, api), "the CLI draws\n%s\nthe API\n%s", cli, api)
}
