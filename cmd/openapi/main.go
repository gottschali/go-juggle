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
	"io"
	"log"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/web"
)

func main() {
	mcpOnly := flag.Bool("mcp", false, "emit only operations tagged with x-mcp: true, with unused schemas pruned")
	serverURL := flag.String("server", "https://juggle.ch/api/v1", "server URL to include when -mcp is set")
	flag.Parse()

	deps := web.Deps{
		Queries: dbgen.New(nil),
	}
	srv := httptest.NewServer(web.NewHandler(deps))
	defer srv.Close()

	resp, err := http.Get(srv.URL + "/api/v1/openapi.json")
	if err != nil {
		log.Fatalf("fetch openapi spec: %v", err)
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode != http.StatusOK {
		log.Fatalf("fetch openapi spec: unexpected status %s", resp.Status)
	}
	if !*mcpOnly {
		if _, err := io.Copy(os.Stdout, resp.Body); err != nil {
			log.Fatalf("write spec: %v", err)
		}
		return
	}

	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		log.Fatalf("read spec: %v", err)
	}
	filtered, err := filterMCPSpec(raw, *serverURL)
	if err != nil {
		log.Fatalf("filter mcp spec: %v", err)
	}
	if _, err := os.Stdout.Write(filtered); err != nil {
		log.Fatalf("write filtered spec: %v", err)
	}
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
	for _, m := range httpMethods {
		if k == m {
			return true
		}
	}
	return false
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
