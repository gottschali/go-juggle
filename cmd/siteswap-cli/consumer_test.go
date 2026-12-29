package main

import (
	"go/ast"
	"go/parser"
	"go/token"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/siteswapsvc"
)

// notInCLI are the SiteswapService methods no command calls, and why.
var notInCLI = map[string]string{
	"GeneratePatternsBounded":  "the API's caps; generate calls the uncapped GeneratePatterns",
	"MakeDiagramBounded":       "the API's cap; diagram calls the uncapped MakeDiagram",
	"MakeGraphJSONBounded":     "the API's cap; states graph calls the uncapped MakeGraphJSON",
	"MakeSyncGraphJSONBounded": "the API's cap; states graph --sync calls the uncapped MakeSyncGraphJSON",
	"EdgeCoverBounded":         "the API's cap; edge-cover calls the uncapped EdgeCover",
	"MakeRoutine":              "the throws the animator plays through several patterns; transition prints what joins patterns",
	"TransitionBounded":        "the API's caps; transition calls the uncapped Transition",
	"MakeDiagramGrid":          "the cells the web app draws its interactive table from; diagram prints the table",
	"MakeDiagramGridBounded":   "MakeDiagramGrid with the API's cap",
	"MakeDiagramPath":          "the cells a pattern lights up in the web app's table",
	"MakeDiagramPathBounded":   "MakeDiagramPath with the API's cap",
	"CompletePattern":          "the suggestions of the web app's pattern field, worked out as it is typed",
	"MakeGraphSVG":             "graphviz's layout of the DOT that states graph prints, left to dot -Tsvg",
	"GraphEdgeCover":           "walks the graph the browser draws; edge-cover walks the full graph with EdgeCover",
	"GraphRandomWalk":          "walks the graph the browser draws; generate --random picks patterns from the command line",
	"GraphTransition":          "walks the graph the browser draws; transition walks the full graph with Transition",
	"DeriveSteps":              "the Siteswap Explorer's steps, interactive in the web app; no command yet",
	"FillPatternGraph":         "the Siteswap Explorer's graph; no command yet",
	"RepeatPattern":            "a Siteswap Explorer step; no command yet",
	"SwapPatternSites":         "a Siteswap Explorer step; no command yet",
}

// TestEveryServiceMethodHasACommand is the CLI's side of what wasmapi's
// test does for the browser: every SiteswapService method is called
// by some command, or notInCLI says why not.
func TestEveryServiceMethodHasACommand(t *testing.T) {
	called := map[string]bool{}
	files, err := filepath.Glob("*.go")
	require.NoError(t, err)
	fset := token.NewFileSet()
	for _, name := range files {
		if strings.HasSuffix(name, "_test.go") {
			continue
		}
		f, err := parser.ParseFile(fset, name, nil, 0)
		require.NoError(t, err)
		ast.Inspect(f, func(n ast.Node) bool {
			if sel, ok := n.(*ast.SelectorExpr); ok {
				if id, ok := sel.X.(*ast.Ident); ok && id.Name == "sss" {
					called[sel.Sel.Name] = true
				}
			}
			return true
		})
	}
	typ := reflect.TypeFor[*siteswapsvc.SiteswapService]()
	for m := range typ.Methods() {
		_, skipped := notInCLI[m.Name]
		switch {
		case skipped && called[m.Name]:
			t.Errorf("%s is in notInCLI but a command calls it", m.Name)
		case !skipped && !called[m.Name]:
			t.Errorf("no command calls SiteswapService.%s: add one, or record why not in notInCLI", m.Name)
		}
	}
	for name := range notInCLI {
		_, ok := typ.MethodByName(name)
		assert.True(t, ok, "notInCLI names %s, which SiteswapService does not have", name)
	}
}
