package wasmapi

import (
	"reflect"
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/gottschali/go-juggle/internal/siteswapsvc"
)

// serviceMethods returns the exported method names of *siteswapsvc.SiteswapService.
func serviceMethods() []string {
	typ := reflect.TypeOf(siteswapsvc.NewSiteswapService())
	names := make([]string, 0, typ.NumMethod())
	for method := range typ.Methods() {
		names = append(names, method.Name)
	}
	return names
}

// Every service method must be exposed via the WASM module or explicitly
// marked server-only, so new endpoints cannot silently miss the browser build.
func TestServiceMethodsAreExposedOrServerOnly(t *testing.T) {
	exposed := make(map[string]bool, len(Functions))
	for _, method := range Functions {
		exposed[method] = true
	}
	for _, method := range serviceMethods() {
		if !exposed[method] && ServerOnly[method] == "" {
			t.Errorf("siteswapsvc.SiteswapService.%s is not exposed to the browser: "+
				"add it to wasmapi.Functions (plus a handler in cmd/wasm-siteswap/main.go "+
				"and the api declaration in apps/web/src/wasm/goSiteswap.ts), "+
				"or record why it is server-only in wasmapi.ServerOnly", method)
		}
	}
}

// The declarations must not reference service methods that no longer exist.
func TestDeclaredMethodsExist(t *testing.T) {
	methods := make(map[string]bool)
	for _, name := range serviceMethods() {
		methods[name] = true
	}
	for fn, method := range Functions {
		if method != "" && !methods[method] {
			t.Errorf("wasmapi.Functions[%q] names service method %s, which does not exist", fn, method)
		}
	}
	for method := range ServerOnly {
		assert.True(t, methods[method])
	}
}
