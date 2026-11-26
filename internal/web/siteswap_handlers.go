package web

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/gottschali/go-juggle/internal/siteswapsvc"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// generateTimeout bounds one /generate request. The generator can search a
// long way without producing anything the filters accept, so the result
// limit alone does not bound the work; this does, and the collector notices
// the expired context and stops.
// svgMediaType is the content type of the graph endpoint's body.
const svgMediaType = "image/svg+xml"

const generateTimeout = 20 * time.Second

// graphSVGTimeout bounds laying out one /graph/svg with graphviz.
const graphSVGTimeout = 10 * time.Second

// graphSizeStatus reports a graph the server declined to build, or any
// other parameter problem, as 422. Both are the client asking for something
// it can fix by asking for less, or differently; returning the bare error
// would make huma render them as 500s.
func graphSizeStatus(err error) error {
	return huma.Error422UnprocessableEntity(err.Error())
}

// generateStatus separates a search that ran out of time from a bad
// request, so a client can tell "ask for less" from "ask differently".
func generateStatus(err error) error {
	if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) {
		return huma.Error503ServiceUnavailable(
			"the search did not finish in time; narrow the ranges or lower the limit")
	}
	return huma.Error422UnprocessableEntity(err.Error())
}

type diagramOutput struct {
	Body siteswapsvc.DiagramResult
}
type generateOutput struct {
	Body siteswapsvc.GenerateResult
}

type walkOutput struct {
	Body siteswapsvc.GraphWalk
}

type transformOutput struct {
	Body siteswapsvc.TransformResult
}

type infoOutput struct {
	Body siteswap.Siteswap
}

type graphOutput struct {
	Body siteswap.GraphJSON
}

type diagramGridOutput struct {
	Body siteswap.DiagramGrid
}

type diagramPathOutput struct {
	Body siteswap.DiagramPath
}

type ladderOutput struct {
	Body siteswap.Ladder
}

type ladderTextOutput struct {
	ContentType string `header:"Content-Type"`
	Body        []byte
}

type graphSVGOutput struct {
	ContentType string `header:"Content-Type"`
	Body        []byte
}

// registerSiteswapRoutes adds the siteswap library endpoints. They need no
// database and no account, so they are registered whether or not the
// server has a DATABASE_URL.
func registerSiteswapRoutes(api huma.API) {
	api = tagged(api, "Siteswap")
	sss := siteswapsvc.NewSiteswapService()
	registerPatternImageRoute(api, sss)

	huma.Register(api, huma.Operation{
		OperationID: "get-diagram",
		Method:      http.MethodGet,
		Path:        "/diagram",
		Summary:     "Get the transition diagram as text",
	}, func(_ context.Context, input *struct {
		Props  int `query:"props" minimum:"1" maximum:"20" example:"3" doc:"Number of props"`
		Height int `query:"height" minimum:"0" maximum:"20" example:"5" doc:"Maximum height of throws"`
	}) (*diagramOutput, error) {
		resp := &diagramOutput{}
		res, err := sss.MakeDiagramBounded(siteswapsvc.DiagramParams{
			Props:  fmt.Sprintf("%d", input.Props),
			Height: fmt.Sprintf("%d", input.Height),
		})
		if err != nil {
			return nil, graphSizeStatus(err)
		}
		resp.Body = *res
		return resp, nil
	})

	// Structured JSON form of the transition diagram: typed cells (throws,
	// corridors, diagonals) plus state headers, so clients can render it as a
	// table and walk it interactively instead of parsing the ASCII /diagram.
	huma.Register(api, huma.Operation{
		OperationID: "get-diagram-grid",
		Method:      http.MethodGet,
		Path:        "/diagram/grid",
		Summary:     "Get the transition diagram as a grid of cells",
	}, func(_ context.Context, input *struct {
		Props  int `query:"props" minimum:"1" maximum:"20" example:"3" doc:"Number of props"`
		Height int `query:"height" minimum:"0" maximum:"20" example:"5" doc:"Maximum height of throws"`
	}) (*diagramGridOutput, error) {
		res, err := sss.MakeDiagramGridBounded(
			fmt.Sprintf("%d", input.Props),
			fmt.Sprintf("%d", input.Height),
		)
		if err != nil {
			return nil, graphSizeStatus(err)
		}
		return &diagramGridOutput{Body: *res}, nil
	})

	// Cells that a siteswap pattern traces through the transition diagram, used
	// to highlight the pattern. The diagram is sized from the pattern's props.
	huma.Register(api, huma.Operation{
		OperationID: "get-diagram-path",
		Method:      http.MethodGet,
		Path:        "/diagram/path/{pattern}",
		Summary:     "Get the cells a pattern traces through the diagram",
	}, func(_ context.Context, input *struct {
		Pattern string `path:"pattern" maxLength:"256" example:"531" doc:"The siteswap pattern"`
		Height  int    `query:"height" minimum:"1" maximum:"20" example:"5" doc:"Maximum height of throws"`
	}) (*diagramPathOutput, error) {
		res, err := sss.MakeDiagramPathBounded(input.Pattern, fmt.Sprintf("%d", input.Height))
		if err != nil {
			return nil, graphSizeStatus(err)
		}
		return &diagramPathOutput{Body: *res}, nil
	})

	// Every throw of every prop over some beats: what the ladder diagrams
	// are drawn from, with the hand, prop and orbit of each throw.
	huma.Register(api, huma.Operation{
		OperationID: "get-ladder",
		Method:      http.MethodGet,
		Path:        "/ladder/{pattern}",
		Summary:     "Get a pattern's throws over some beats, with the prop and orbit of each",
	}, func(_ context.Context, input *struct {
		Pattern string `path:"pattern" maxLength:"256" example:"531" doc:"The siteswap pattern"`
		Repeat  string `query:"repeat" default:"period" example:"full" doc:"How long: period, span (one round of the hands, twice the period when an odd one swaps them), full (the full period, until every prop is back in its hand), or a number of periods"`
		Beats   int    `query:"beats" minimum:"0" maximum:"2000" example:"24" doc:"That many beats instead of repeat"`
	}) (*ladderOutput, error) {
		res, err := sss.MakeLadder(input.Pattern, input.Repeat, input.Beats)
		if err != nil {
			return nil, graphSizeStatus(err)
		}
		return &ladderOutput{Body: *res}, nil
	})

	// The transformations: a pattern onto the beats of a rhythm, and one hand
	// moved a beat between async and sync.
	huma.Register(api, huma.Operation{
		OperationID: "retime-siteswap",
		Method:      http.MethodGet,
		Path:        "/retime/{pattern}",
		Summary:     "Re-time a pattern onto the beats of a rhythm",
	}, func(_ context.Context, input *struct {
		Pattern string `path:"pattern" maxLength:"64" example:"(6x,2x)(4,6x)(4x,0)(6,4)" doc:"The siteswap pattern, one juggler's"`
		Rhythm  string `query:"rhythm" required:"true" example:"4:3" doc:"The rhythm, faster hand first"`
	}) (*transformOutput, error) {
		res, err := sss.Retime(input.Pattern, input.Rhythm)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		return &transformOutput{Body: *res}, nil
	})
	huma.Register(api, huma.Operation{
		OperationID: "slide-siteswap",
		Method:      http.MethodGet,
		Path:        "/slide/{pattern}",
		Summary:     "Slide a pattern between async and sync",
	}, func(_ context.Context, input *struct {
		Pattern string `path:"pattern" maxLength:"256" example:"51" doc:"The siteswap pattern, one juggler's async or sync"`
	}) (*transformOutput, error) {
		res, err := sss.Slide(input.Pattern)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		return &transformOutput{Body: *res}, nil
	})

	// The same ladder drawn as text, for printing or pasting.
	huma.Register(api, huma.Operation{
		OperationID: "get-ladder-text",
		Method:      http.MethodGet,
		Path:        "/ladder/{pattern}/text",
		Summary:     "Draw a pattern's ladder diagram as text",
	}, func(_ context.Context, input *struct {
		Pattern string `path:"pattern" maxLength:"256" example:"531" doc:"The siteswap pattern"`
		Repeat  string `query:"repeat" default:"period" example:"full" doc:"How long: period, span (one round of the hands, twice the period when an odd one swaps them), full (the full period, until every prop is back in its hand), or a number of periods"`
		Beats   int    `query:"beats" minimum:"0" maximum:"2000" example:"24" doc:"That many beats instead of repeat"`
		Hands   int    `query:"hands" minimum:"1" maximum:"2" default:"2" doc:"Rows per juggler: 1 draws one axis with arcs, 2 a row for each hand"`
		Color   string `query:"color" enum:"none,orbit,prop,height" default:"none" doc:"What to colour the throws by, with ANSI escapes"`
	}) (*ladderTextOutput, error) {
		res, err := sss.MakeLadderText(input.Pattern, input.Repeat, input.Beats, input.Hands, input.Color)
		if err != nil {
			return nil, graphSizeStatus(err)
		}
		return &ladderTextOutput{ContentType: "text/plain; charset=utf-8", Body: []byte(res)}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "generate-siteswaps",
		Method:      http.MethodGet,
		Path:        "/generate",
		Summary:     "Generate siteswaps",
	}, func(ctx context.Context, input *struct {
		Props          int    `query:"props" minimum:"1" maximum:"20" example:"3" doc:"Number of props"`
		Height         string `query:"height" doc:"Height range"`
		Period         string `query:"period" doc:"Period range"`
		Multiplex      string `query:"multiplex" doc:"Multiplex number"`
		Rhythm         string `query:"rhythm" example:"3:2" doc:"Generate the polyrhythms of this rhythm, faster hand first, up to 7:6; the period then counts cycles (up to 3) and the heights are whole values"`
		ExcludeHeights string `query:"exclude_heights" example:"1,2" doc:"Comma-separated list of heights to exclude"`
		MustHeights    string `query:"must_heights" example:"5,7" doc:"Comma-separated list of heights that must each appear (repeats mean required counts)"`
		Filter         string `query:"filter" example:"prime=only,single_orbit=only" doc:"Filter spec: comma-separated criteria=type pairs. Criteria: prime, excited, single_orbit, repeated, sync. Types: include, exclude, only. Sync patterns, like (4x,2x), count their period in pairs (up to 10) and are excluded unless the filter names them."`
		Sorters        string `query:"sorters" example:"props=asc,excited=asc,notation=asc" doc:"Sorting specification"`
		Limit          int    `query:"limit" minimum:"1" maximum:"100000" default:"10000" example:"1000" doc:"Stop after this many siteswaps; the response is then marked truncated"`
	}) (*generateOutput, error) {
		ctx, cancel := context.WithTimeout(ctx, generateTimeout)
		defer cancel()

		resp := &generateOutput{}
		res, err := sss.GeneratePatternsBounded(ctx, siteswapsvc.GenerateParams{
			Props:          fmt.Sprintf("%d", input.Props),
			Height:         input.Height,
			Period:         input.Period,
			Multiplex:      input.Multiplex,
			Rhythm:         input.Rhythm,
			ExcludeHeights: input.ExcludeHeights,
			MustHeights:    input.MustHeights,
			Filters:        input.Filter,
			Sorters:        input.Sorters,
			Limit:          input.Limit,
		})
		if err != nil {
			return nil, generateStatus(err)
		}
		resp.Body = *res
		return resp, nil
	})

	// The walks through the full state graph: one juggling each of some
	// patterns, and one taking every transition.
	huma.Register(api, huma.Operation{
		OperationID: "get-transition",
		Method:      http.MethodGet,
		Path:        "/transition",
		Summary:     "Find a shortest siteswap that juggles each of some patterns once",
	}, func(_ context.Context, input *struct {
		Patterns []string `query:"patterns" required:"true" minItems:"1" maxItems:"8" example:"531,441" doc:"The vanilla patterns, all with the same props"`
		OneWay   bool     `query:"one_way" doc:"Go from the first pattern to the last instead of coming back"`
	}) (*walkOutput, error) {
		res, err := sss.TransitionBounded(input.Patterns, input.OneWay)
		if err != nil {
			return nil, graphSizeStatus(err)
		}
		return &walkOutput{Body: *res}, nil
	})
	huma.Register(api, huma.Operation{
		OperationID: "get-edge-cover",
		Method:      http.MethodGet,
		Path:        "/edge-cover",
		Summary:     "Find a shortest walk through every transition of the state graph",
	}, func(_ context.Context, input *struct {
		Props     int    `query:"props" minimum:"1" maximum:"20" example:"3" doc:"Number of props"`
		Height    int    `query:"height" minimum:"0" maximum:"20" example:"5" doc:"Maximum height of throws"`
		Multiplex int    `query:"multiplex" minimum:"1" maximum:"10" default:"1" example:"1" doc:"Multiplex number"`
		Start     string `query:"start" maxLength:"64" example:"1101" doc:"State a closed walk starts at (default the ground state)"`
		Open      bool   `query:"open" doc:"Let the walk start and end in any state"`
	}) (*walkOutput, error) {
		res, err := sss.EdgeCoverBounded(siteswapsvc.EdgeCoverParams{
			Props:     fmt.Sprintf("%d", input.Props),
			Height:    fmt.Sprintf("%d", input.Height),
			Multiplex: fmt.Sprintf("%d", input.Multiplex),
			Start:     input.Start,
			Open:      input.Open,
		})
		if err != nil {
			return nil, graphSizeStatus(err)
		}
		return &walkOutput{Body: *res}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "get-siteswap-info",
		Method:      http.MethodGet,
		Path:        "/info/{pattern}",
		Summary:     "Analyze a siteswap",
	}, func(_ context.Context, input *struct {
		Pattern string `path:"pattern" maxLength:"256" example:"7441" doc:"The siteswap pattern to analyze"`
	}) (*infoOutput, error) {
		resp := &infoOutput{}
		resp.Body = *sss.GetSiteswapInfo(input.Pattern)
		return resp, nil
	})

	// Structured JSON representation of the full state graph. Returns nodes
	// (states) and labeled edges (transitions) so clients can render the graph
	// interactively instead of consuming the pre-rendered SVG from /graph/svg.
	huma.Register(api, huma.Operation{
		OperationID: "get-state-graph",
		Method:      http.MethodGet,
		Path:        "/graph",
		Summary:     "Get the state graph",
	}, func(_ context.Context, input *struct {
		Props     int  `query:"props" minimum:"1" maximum:"20" example:"3" doc:"Number of props"`
		Height    int  `query:"height" minimum:"0" maximum:"20" example:"5" doc:"Maximum height of throws"`
		Multiplex int  `query:"multiplex" minimum:"1" maximum:"10" default:"1" example:"1" doc:"Multiplex number"`
		Sync      bool `query:"sync" example:"false" doc:"The graph of solo sync patterns, whose throws are even and made by both hands at once; multiplex is ignored"`
	}) (*graphOutput, error) {
		if input.Sync {
			res, err := sss.MakeSyncGraphJSONBounded(fmt.Sprintf("%d", input.Props), fmt.Sprintf("%d", input.Height))
			if err != nil {
				return nil, graphSizeStatus(err)
			}
			return &graphOutput{Body: *res}, nil
		}
		res, err := sss.MakeGraphJSONBounded(
			fmt.Sprintf("%d", input.Props),
			fmt.Sprintf("%d", input.Height),
			fmt.Sprintf("%d", input.Multiplex),
		)
		if err != nil {
			return nil, graphSizeStatus(err)
		}
		return &graphOutput{Body: *res}, nil
	})

	// Structured JSON representation of the state graph for a specific pattern.
	huma.Register(api, huma.Operation{
		OperationID: "get-pattern-state-graph",
		Method:      http.MethodGet,
		Path:        "/graph/{pattern}",
		Summary:     "Get a pattern's state graph",
	}, func(_ context.Context, input *struct {
		Pattern  string `path:"pattern" maxLength:"256" example:"531" doc:"The siteswap pattern"`
		Compress bool   `query:"compress" example:"false" doc:"Merge parallel edges between the same pair of states"`
	}) (*graphOutput, error) {
		res, err := sss.MakeGraphForPatternJSON(input.Pattern, input.Compress)
		if err != nil {
			return nil, graphSizeStatus(err)
		}
		return &graphOutput{Body: *res}, nil
	})

	// The state graph laid out by graphviz, for clients that only want to
	// show it. Raw SVG rather than JSON, so it can be an <img> source.
	huma.Register(api, huma.Operation{
		OperationID: "get-graph-svg",
		Method:      http.MethodGet,
		Path:        "/graph/svg",
		Summary:     "Get graph SVG",
		Responses: map[string]*huma.Response{
			"200": {
				Description: "The state graph as SVG",
				Content:     map[string]*huma.MediaType{svgMediaType: {Schema: &huma.Schema{Type: huma.TypeString}}},
			},
		},
	}, func(ctx context.Context, input *struct {
		Props     string `query:"props" default:"3" example:"3" doc:"Number of props"`
		Height    string `query:"height" default:"5" example:"5" doc:"Maximum height of throws"`
		Multiplex string `query:"multiplex" default:"1" example:"1" doc:"Multiplex number"`
	}) (*graphSVGOutput, error) {
		ctx, cancel := context.WithTimeout(ctx, graphSVGTimeout)
		defer cancel()

		svg, err := sss.MakeGraphSVG(ctx, "", input.Props, input.Height, input.Multiplex, false)
		if err != nil {
			return nil, graphSizeStatus(err)
		}
		return &graphSVGOutput{ContentType: svgMediaType, Body: []byte(svg)}, nil
	})
}
