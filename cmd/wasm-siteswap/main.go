//go:build js && wasm

// Command wasm-siteswap exposes the siteswap library to the browser.
// It registers a __goSiteswap object on the JavaScript global scope whose
// functions mirror the HTTP API endpoints: they call the same service layer
// and marshal the same DTOs, so their JSON matches the API responses exactly.
// Each function returns {data: <JSON string>} or {error: <message>}.
package main

import (
	"encoding/json"
	"fmt"
	"strconv"
	"syscall/js"

	"github.com/gottschali/go-juggle/cmd/wasm-siteswap/wasmapi"
	"github.com/gottschali/go-juggle/internal/siteswapsvc"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

var svc = siteswapsvc.NewSiteswapService()

// result marshals v into {data} or reports err as {error}.
func result(v any, err error) any {
	if err != nil {
		return map[string]any{"error": err.Error()}
	}
	b, err := json.Marshal(v)
	if err != nil {
		return map[string]any{"error": err.Error()}
	}
	return map[string]any{"data": string(b)}
}

// register exposes fn on api, converting panics into {error} results so a
// single bad call cannot terminate the whole WASM runtime.
func register(api js.Value, name string, fn func(args []js.Value) any) {
	api.Set(name, js.FuncOf(func(_ js.Value, args []js.Value) (res any) {
		defer func() {
			if r := recover(); r != nil {
				res = map[string]any{"error": fmt.Sprintf("panic in %s: %v", name, r)}
			}
		}()
		return fn(args)
	}))
}

// handlers implements every function declared in wasmapi.Functions. main
// registers them through that declaration, so a mismatch in either direction
// panics at startup (caught by the vitest tests that load the real module).
var handlers = map[string]func(args []js.Value) any{
	"info": func(args []js.Value) any {
		return result(svc.GetSiteswapInfo(args[0].String()), nil)
	},

	"diagram": func(args []js.Value) any {
		res, err := svc.MakeDiagram(siteswapsvc.DiagramParams{
			Props:  args[0].String(),
			Height: args[1].String(),
		})
		return result(res, err)
	},

	"diagramGrid": func(args []js.Value) any {
		res, err := svc.MakeDiagramGrid(args[0].String(), args[1].String())
		return result(res, err)
	},

	"diagramPath": func(args []js.Value) any {
		res, err := svc.MakeDiagramPath(args[0].String(), args[1].String())
		return result(res, err)
	},

	"generate": func(args []js.Value) any {
		var params siteswapsvc.GenerateParams
		if err := json.Unmarshal([]byte(args[0].String()), &params); err != nil {
			return result(nil, fmt.Errorf("invalid generate params: %w", err))
		}
		res, err := svc.GeneratePatterns(params)
		return result(res, err)
	},

	// generateStream(paramsJson, onBatch) runs the same generation as
	// `generate`, invoking onBatch with the JSON of each batch of patterns as
	// it is found. Returning a falsy value from onBatch stops the search. The
	// final result carries the sort order instead of the patterns, which have
	// all gone out through the callback already.
	"generateStream": func(args []js.Value) any {
		var params siteswapsvc.GenerateParams
		if err := json.Unmarshal([]byte(args[0].String()), &params); err != nil {
			return result(nil, fmt.Errorf("invalid generate params: %w", err))
		}
		onBatch := args[1]
		if onBatch.Type() != js.TypeFunction {
			return result(nil, fmt.Errorf("generateStream: second argument must be a function"))
		}
		res, err := svc.GeneratePatternsStream(params, func(batch []*siteswap.Siteswap) bool {
			b, err := json.Marshal(batch)
			if err != nil {
				return false
			}
			return onBatch.Invoke(string(b)).Truthy()
		})
		return result(res, err)
	},

	// complete(paramsJson) is the pattern field's suggestions for a prefix.
	"complete": func(args []js.Value) any {
		var params siteswapsvc.CompleteParams
		if err := json.Unmarshal([]byte(args[0].String()), &params); err != nil {
			return result(nil, fmt.Errorf("invalid complete params: %w", err))
		}
		res, err := svc.CompletePattern(params)
		return result(res, err)
	},

	"graph": func(args []js.Value) any {
		res, err := svc.MakeGraphJSON(args[0].String(), args[1].String(), args[2].String())
		return result(res, err)
	},

	// syncGraph(props, height) is graph for solo sync patterns.
	"syncGraph": func(args []js.Value) any {
		res, err := svc.MakeSyncGraphJSON(args[0].String(), args[1].String())
		return result(res, err)
	},

	// patternGraph(pattern) is the state graph of just the pattern's own
	// states and throws.
	"patternGraph": func(args []js.Value) any {
		res, err := svc.MakeGraphForPatternJSON(args[0].String(), false)
		return result(res, err)
	},

	// ladder(pattern, repeat, beats) is the pattern's throws over some beats;
	// beats is a number as a string, "0" for as long as repeat says.
	"ladder": func(args []js.Value) any {
		beats, err := strconv.Atoi(args[2].String())
		if err != nil {
			return result(nil, fmt.Errorf("invalid beats: %s", args[2].String()))
		}
		res, err := svc.MakeLadder(args[0].String(), args[1].String(), beats)
		return result(res, err)
	},

	// ladderText(pattern, repeat, beats, hands, color) is the same drawn as text.
	"ladderText": func(args []js.Value) any {
		beats, err := strconv.Atoi(args[2].String())
		if err != nil {
			return result(nil, fmt.Errorf("invalid beats: %s", args[2].String()))
		}
		hands, err := strconv.Atoi(args[3].String())
		if err != nil {
			return result(nil, fmt.Errorf("invalid hands: %s", args[3].String()))
		}
		res, err := svc.MakeLadderText(args[0].String(), args[1].String(), beats, hands, args[4].String())
		return result(res, err)
	},

	// routine(stepsJson) is the steps' patterns ({pattern, beats}) joined.
	"routine": func(args []js.Value) any {
		var steps []siteswap.RoutineStep
		if err := json.Unmarshal([]byte(args[0].String()), &steps); err != nil {
			return result(nil, fmt.Errorf("invalid routine: %w", err))
		}
		res, err := svc.MakeRoutine(steps)
		return result(res, err)
	},

	// retime(pattern, rhythm) is the pattern on the beats of the rhythm, 3:2.
	"retime": func(args []js.Value) any {
		res, err := svc.Retime(args[0].String(), args[1].String())
		return result(res, err)
	},

	// slide(pattern) is the pattern with one hand moved a beat.
	"slide": func(args []js.Value) any {
		res, err := svc.Slide(args[0].String())
		return result(res, err)
	},

	// sprung(pattern, filler) is the async pattern sprung, desprung(pattern,
	// filler) a sprung one made async again; a filler of 0 is 2.
	"sprung": func(args []js.Value) any {
		res, err := svc.Sprung(args[0].String(), args[1].Int())
		return result(res, err)
	},
	"desprung": func(args []js.Value) any {
		res, err := svc.Desprung(args[0].String(), args[1].Int())
		return result(res, err)
	},

	// rearrange(throws) is the throws in an order that juggles.
	"rearrange": func(args []js.Value) any {
		res, err := svc.Rearrange(args[0].String())
		return result(res, err)
	},

	// prechac(pattern, jugglers) is a vanilla siteswap in Prechac notation,
	// or a Prechac pattern as a siteswap.
	"prechac": func(args []js.Value) any {
		jugglers, err := strconv.Atoi(args[1].String())
		if err != nil {
			return result(nil, fmt.Errorf("invalid jugglers: %s", args[1].String()))
		}
		res, err := svc.Prechac(args[0].String(), jugglers)
		return result(res, err)
	},

	// derive(target, root) is the repeat and swap steps from root to target.
	"derive": func(args []js.Value) any {
		res, err := svc.DeriveSteps(args[0].String(), args[1].String())
		return result(res, err)
	},

	// swapSites(pattern, from, to) swaps the landing sites of two throws.
	"swapSites": func(args []js.Value) any {
		from, to := args[1].Int(), args[2].Int()
		res, err := svc.SwapPatternSites(args[0].String(), from, to)
		return result(res, err)
	},

	// repeatPattern(pattern, k) is the pattern juggled k times in a row.
	"repeatPattern": func(args []js.Value) any {
		res, err := svc.RepeatPattern(args[0].String(), args[1].Int())
		return result(res, err)
	},

	// fillPatternGraph(root, presentJson) completes the explorer's graph;
	// presentJson is a JSON array of the patterns already in it.
	"fillPatternGraph": func(args []js.Value) any {
		var present []string
		if err := json.Unmarshal([]byte(args[1].String()), &present); err != nil {
			return result(nil, fmt.Errorf("invalid patterns: %w", err))
		}
		res, err := svc.FillPatternGraph(args[0].String(), present)
		return result(res, err)
	},

	// graphEdgeCover(edgesJson, open, start) is a shortest walk through every
	// edge of the graph; edgesJson is a JSON array of {source, target}.
	"graphEdgeCover": func(args []js.Value) any {
		var edges []siteswapsvc.GraphLink
		if err := json.Unmarshal([]byte(args[0].String()), &edges); err != nil {
			return result(nil, fmt.Errorf("invalid edges: %w", err))
		}
		res, err := svc.GraphEdgeCover(edges, args[1].Bool(), args[2].String())
		return result(res, err)
	},

	// graphRandomWalk(edgesJson, steps, open, start) is a random walk of that
	// many steps; a closed one ends where it starts.
	"graphRandomWalk": func(args []js.Value) any {
		var edges []siteswapsvc.GraphLink
		if err := json.Unmarshal([]byte(args[0].String()), &edges); err != nil {
			return result(nil, fmt.Errorf("invalid edges: %w", err))
		}
		res, err := svc.GraphRandomWalk(edges, args[1].Int(), args[2].Bool(), args[3].String())
		return result(res, err)
	},

	// graphTransition(edgesJson, statesJson, patternsJson, oneWay) is a shortest
	// walk through the given states, or juggling the given patterns: closed, or
	// one way from the first to the last.
	"graphTransition": func(args []js.Value) any {
		var edges []siteswapsvc.GraphLink
		if err := json.Unmarshal([]byte(args[0].String()), &edges); err != nil {
			return result(nil, fmt.Errorf("invalid edges: %w", err))
		}
		var states, patterns []string
		if err := json.Unmarshal([]byte(args[1].String()), &states); err != nil {
			return result(nil, fmt.Errorf("invalid states: %w", err))
		}
		if err := json.Unmarshal([]byte(args[2].String()), &patterns); err != nil {
			return result(nil, fmt.Errorf("invalid patterns: %w", err))
		}
		res, err := svc.GraphTransition(edges, states, patterns, args[3].Bool())
		return result(res, err)
	},
}

func main() {
	if len(handlers) != len(wasmapi.Functions) {
		panic(fmt.Sprintf("wasmapi.Functions declares %d functions but main.go implements %d",
			len(wasmapi.Functions), len(handlers)))
	}

	api := js.Global().Get("Object").New()
	for name := range wasmapi.Functions {
		fn, ok := handlers[name]
		if !ok {
			panic(fmt.Sprintf("wasmapi.Functions declares %q but main.go has no handler for it", name))
		}
		register(api, name, fn)
	}

	js.Global().Set("__goSiteswap", api)
	if ready := js.Global().Get("__goSiteswapReady"); ready.Type() == js.TypeFunction {
		ready.Invoke()
	}

	// Keep the Go runtime alive so the registered callbacks stay valid.
	select {}
}
