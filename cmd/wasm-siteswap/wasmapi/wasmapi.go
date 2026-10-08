// Package wasmapi declares the API surface of the wasm-siteswap module in a
// build-tag-free package, so regular (non-js) tests can check it stays in
// sync with the service layer and main.go can verify its registrations
// against it at startup.
package wasmapi

// Functions maps every function name the WASM module registers on
// __goSiteswap to the service.SiteswapService method it wraps (empty when it
// wraps something else). The frontend declares the same names in
// apps/web/src/wasm/goSiteswap.ts; a vitest test compares that declaration
// against the functions the loaded module actually registers.
var Functions = map[string]string{
	"info":         "GetSiteswapInfo",
	"parsePattern": "", // wraps siteswap.ParseTokens
	"diagram":      "MakeDiagram",
	"diagramGrid":  "MakeDiagramGrid",
	"diagramPath":  "MakeDiagramPath",
	"generate":     "GeneratePatterns",
	// generateStream takes a callback the Go side invokes with each batch of
	// patterns; the worker forwards those to the page while the search runs on.
	"generateStream": "GeneratePatternsStream",
	"graph":          "MakeGraphJSON",
	// patternGraph is a pattern's own states and throws: the condensed
	// state graph, without enumerating the whole (possibly huge) graph.
	"patternGraph": "MakeGraphForPatternJSON",
}

// ServerOnly lists the SiteswapService methods deliberately not exposed to
// the browser. Every exported service method must appear either here or in
// Functions; the test in this package fails otherwise, so adding a service
// method forces a decision about its WASM exposure.
var ServerOnly = map[string]string{
	"GeneratePatternsBounded": "range limits for the HTTP API; in the browser the work is the user's own, so `generate` wraps the unbounded GeneratePatterns",
	"MakeGraphSVG":            "pre-rendered SVG endpoint; the frontend renders the /graph JSON itself",
	"MakeGraph":               "DOT output backing MakeGraphSVG",
	"MakeGraphForPattern":     "DOT output backing MakeGraphSVG",
}
