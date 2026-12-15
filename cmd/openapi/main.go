// Command openapi prints the application's OpenAPI spec (JSON) to stdout.
// Used to generate the frontend's TypeScript API types and the MCP tool
// registry without needing a live Postgres: the DB-backed routes are
// registered with dbgen.New(nil) and no transaction starter, which is safe
// here because building the spec only walks each handler's request/response
// types via reflection — it never executes a query.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strings"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/web"
)

func main() {
	mcpOnly := flag.Bool("mcp", false, "emit only operations tagged with x-mcp: true, with unused schemas pruned")
	serverURL := flag.String("server", "https://juggle.ch/api/v1", "server URL to include when -mcp is set")
	flag.Parse()

	if err := run(*mcpOnly, *serverURL); err != nil {
		log.Fatal(err)
	}
}

// run writes the spec to stdout. It is apart from main so that the test
// server is closed before main exits with an error.
func run(mcpOnly bool, serverURL string) error {
	deps := web.Deps{
		Queries: dbgen.New(nil),
	}
	srv := httptest.NewServer(web.NewHandler(deps))
	defer srv.Close()

	resp, err := http.Get(srv.URL + "/api/v1/openapi.json")
	if err != nil {
		return fmt.Errorf("fetch openapi spec: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("fetch openapi spec: unexpected status %s", resp.Status)
	}
	if !mcpOnly {
		if _, err := io.Copy(os.Stdout, resp.Body); err != nil {
			return fmt.Errorf("write spec: %w", err)
		}
		return nil
	}

	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		return fmt.Errorf("read spec: %w", err)
	}
	filtered, err := filterMCPSpec(raw, serverURL)
	if err != nil {
		return fmt.Errorf("filter mcp spec: %w", err)
	}
	if _, err := os.Stdout.Write(filtered); err != nil {
		return fmt.Errorf("write filtered spec: %w", err)
	}
	return nil
}

var httpMethods = []string{"get", "put", "post", "delete", "patch", "options", "head", "trace"}

func filterMCPSpec(raw []byte, serverURL string) ([]byte, error) {
	var doc map[string]any
	if err := json.Unmarshal(raw, &doc); err != nil {
		return nil, err
	}

	if serverURL != "" {
		doc["servers"] = []map[string]any{{"url": serverURL}}
	}

	paths, _ := doc["paths"].(map[string]any)
	filteredPaths := map[string]any{}
	for path, itemRaw := range paths {
		item, ok := itemRaw.(map[string]any)
		if !ok {
			continue
		}
		keptItem := map[string]any{}
		hasOp := false
		for k, v := range item {
			if isHTTPMethod(k) {
				op, ok := v.(map[string]any)
				if ok && op["x-mcp"] == true {
					keptItem[k] = op
					hasOp = true
				}
				continue
			}
			keptItem[k] = v
		}
		if hasOp {
			filteredPaths[path] = keptItem
		}
	}
	doc["paths"] = filteredPaths

	if comps, ok := doc["components"].(map[string]any); ok {
		if schemas, ok := comps["schemas"].(map[string]any); ok {
			comps["schemas"] = pruneSchemas(filteredPaths, schemas)
		}
	}

	out, err := json.MarshalIndent(doc, "", "  ")
	if err != nil {
		return nil, err
	}
	return append(out, '\n'), nil
}

func isHTTPMethod(k string) bool {
	return slices.Contains(httpMethods, k)
}

const schemaPrefix = "#/components/schemas/"

func pruneSchemas(paths, schemas map[string]any) map[string]any {
	needed := map[string]bool{}
	var walk func(v any)
	walk = func(v any) {
		switch x := v.(type) {
		case map[string]any:
			if ref, ok := x["$ref"].(string); ok && strings.HasPrefix(ref, schemaPrefix) {
				name := strings.TrimPrefix(ref, schemaPrefix)
				if !needed[name] {
					needed[name] = true
					if s, ok := schemas[name]; ok {
						walk(s)
					}
				}
			}
			for _, child := range x {
				walk(child)
			}
		case []any:
			for _, child := range x {
				walk(child)
			}
		}
	}
	walk(paths)

	kept := map[string]any{}
	for name, s := range schemas {
		if needed[name] {
			kept[name] = maps.Clone(s.(map[string]any))
		}
	}
	return kept
}
