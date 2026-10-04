// Command openapi prints the application's OpenAPI spec (JSON) to stdout.
// Used to generate the frontend's TypeScript API types without needing a
// live Postgres: the DB-backed routes are registered with dbgen.New(nil)
// and no transaction starter, which is safe here because building the spec
// only walks each handler's request/response types via reflection — it
// never executes a query.
package main

import (
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"os"

	"github.com/gin-gonic/gin"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/gottschali/go-juggle/internal/web"
)

func main() {
	gin.SetMode(gin.ReleaseMode)
	r := gin.New()

	deps := web.Deps{
		Queries:         dbgen.New(nil),
		DevLoginEnabled: true,
	}
	web.SetupRoutes(r, deps)

	srv := httptest.NewServer(r)
	defer srv.Close()

	resp, err := http.Get(srv.URL + "/api/v1/openapi.json")
	if err != nil {
		log.Fatalf("fetch openapi spec: %v", err)
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode != http.StatusOK {
		log.Fatalf("fetch openapi spec: unexpected status %s", resp.Status)
	}
	if _, err := io.Copy(os.Stdout, resp.Body); err != nil {
		log.Fatalf("write spec: %v", err)
	}
}
