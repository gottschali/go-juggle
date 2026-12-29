// Package wasmapi declares the API surface of the wasm-siteswap module in a
// build-tag-free package, so regular (non-js) tests can check it stays in
// sync with the service layer and main.go can verify its registrations
// against it at startup.
package wasmapi

// Functions maps every function name the WASM module registers on
// __goSiteswap to the siteswapsvc.SiteswapService method it wraps (empty when it
// wraps something else). The frontend declares the same names in
// apps/web/src/wasm/goSiteswap.ts; a vitest test compares that declaration
// against the functions the loaded module actually registers.
var Functions = map[string]string{
	"info":        "GetSiteswapInfo",
	"diagram":     "MakeDiagram",
	"diagramGrid": "MakeDiagramGrid",
	"diagramPath": "MakeDiagramPath",
	"generate":    "GeneratePatterns",
	// generateStream takes a callback the Go side invokes with each batch of
	// patterns; the worker forwards those to the page while the search runs on.
	"generateStream": "GeneratePatternsStream",
	"graph":          "MakeGraphJSON",
	// syncGraph is graph for solo sync patterns.
	"syncGraph": "MakeSyncGraphJSON",
	// patternGraph is a pattern's own states and throws: the condensed
	// state graph, without enumerating the whole (possibly huge) graph.
	"patternGraph": "MakeGraphForPatternJSON",
	// ladder is every throw of every prop over some beats, ladderText the
	// same drawn as text, for copying.
	"ladder":     "MakeLadder",
	"ladderText": "MakeLadderText",
	// routine is the throws of several patterns joined one to the next, which
	// the animator plays without a cut.
	"routine": "MakeRoutine",
	// retime and slide are the transformations: a pattern onto a rhythm's
	// beats, and one hand moved a beat between async and sync.
	"retime": "Retime",
	"slide":  "Slide",
	// sprung and desprung are the transformations between an async pattern
	// and its sprung version.
	"sprung":   "Sprung",
	"desprung": "Desprung",
	// rearrange is the throws, a siteswap or not, in an order that juggles.
	"rearrange": "Rearrange",
	// complete is the pattern field's suggestions: valid patterns that begin
	// with what was typed, within the field's constraints.
	"complete": "CompletePattern",
	// prechac is a vanilla siteswap in Prechac notation, or the reverse.
	"prechac": "Prechac",
	// derive is the repeat and swap steps from one pattern to another, the
	// Siteswap Explorer's derivation.
	"derive": "DeriveSteps",
	// swapSites and repeatPattern are the explorer's two moves on one
	// pattern, fillPatternGraph its Fill operation.
	"swapSites":        "SwapPatternSites",
	"repeatPattern":    "RepeatPattern",
	"fillPatternGraph": "FillPatternGraph",
	// graphEdgeCover and graphTransition are the graph app's algorithms, run on
	// the edges of the graph as drawn.
	"graphEdgeCover":  "GraphEdgeCover",
	"graphTransition": "GraphTransition",
	// graphRandomWalk is a random walk on the graph as drawn.
	"graphRandomWalk": "GraphRandomWalk",
}

// ServerOnly lists the SiteswapService methods deliberately not exposed to
// the browser. Every exported service method must appear either here or in
// Functions; the test in this package fails otherwise, so adding a service
// method forces a decision about its WASM exposure.
var ServerOnly = map[string]string{
	"GeneratePatternsBounded":  "range limits for the HTTP API; in the browser the work is the user's own, so `generate` wraps the unbounded GeneratePatterns",
	"MakeGraphJSONBounded":     "state-graph size cap for the HTTP API; in the browser the memory spent is the user's own, so `graph` wraps the uncapped MakeGraphJSON",
	"MakeSyncGraphJSONBounded": "the same cap for the sync graph; `syncGraph` wraps the uncapped MakeSyncGraphJSON",
	"MakeDiagramBounded":       "state-graph size cap for the HTTP API; `diagram` wraps the uncapped MakeDiagram",
	"MakeDiagramGridBounded":   "state-graph size cap for the HTTP API; `diagramGrid` wraps the uncapped MakeDiagramGrid",
	"MakeDiagramPathBounded":   "state-graph size cap for the HTTP API; `diagramPath` wraps the uncapped MakeDiagramPath",
	"MakeGraphSVG":             "pre-rendered SVG endpoint; the frontend renders the /graph JSON itself",
	"MakeGraph":                "DOT output backing MakeGraphSVG",
	"MakeGraphForPattern":      "DOT output backing MakeGraphSVG",
	"MakeSyncGraph":            "DOT output of the sync graph, for the CLI",
	"EdgeCover":                "the edge cover of the full graph, for the CLI and the API; the browser covers the graph it draws with `graphEdgeCover`",
	"EdgeCoverBounded":         "EdgeCover with a size cap for the HTTP API",
	"Transition":               "a transition through the full graph, for the CLI and the API; the browser walks the graph it draws with `graphTransition`",
	"TransitionBounded":        "Transition with caps for the HTTP API",
}
