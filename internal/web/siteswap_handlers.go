package web

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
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

// defaultGenerateHeight is the height range /generate searches when the
// client gives none: from 0 up to max(1, 2*props-1), which holds the
// everyday patterns of that many props, capped at the highest throw.
func defaultGenerateHeight(height string, props int) string {
	if strings.TrimSpace(height) != "" {
		return height
	}
	top := min(max(1, 2*props-1), int(siteswap.MaxThrowHeight))
	return "-" + strconv.FormatInt(int64(top), 36)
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

type rearrangeOutput struct {
	Body siteswapsvc.RearrangeResult
}

type prechacOutput struct {
	Body siteswapsvc.PrechacResult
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
		Description: "Returns an ASCII state-transition table for juggling patterns with the given prop count and max throw height.",
		Extensions:  mcpExposed,
	}, func(_ context.Context, input *struct {
		Props  int `query:"props" minimum:"1" maximum:"20" example:"3" doc:"Number of props (balls/clubs)"`
		Height int `query:"height" minimum:"0" maximum:"20" example:"5" doc:"Maximum throw height (0-20)"`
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
		Description: "Returns the transition diagram as structured cells (throws, corridors, diagonals) and state headers.",
		Extensions:  mcpExposed,
	}, func(_ context.Context, input *struct {
		Props  int `query:"props" minimum:"1" maximum:"20" example:"3" doc:"Number of props"`
		Height int `query:"height" minimum:"0" maximum:"20" example:"5" doc:"Maximum throw height (0-20)"`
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
		Description: "Returns the coordinates of cells a siteswap pattern visits in the state-transition diagram.",
		Extensions:  mcpExposed,
	}, func(_ context.Context, input *struct {
		Pattern string `path:"pattern" maxLength:"256" example:"531" doc:"Valid siteswap pattern (e.g. '531', '441', '744')"`
		Height  int    `query:"height" minimum:"0" maximum:"20" example:"5" doc:"Maximum throw height for the diagram (at least the pattern's max throw); defaults to the pattern's own max throw"`
	}) (*diagramPathOutput, error) {
		height := input.Height
		if height == 0 {
			if info := sss.GetSiteswapInfo(input.Pattern); info.Valid {
				height = int(info.MaxHeight)
			}
		}
		res, err := sss.MakeDiagramPathBounded(input.Pattern, fmt.Sprintf("%d", height))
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
		Description: "Lists every throw beat by beat (hand, landing hand, throw height, prop index, and orbit) for vanilla, sync, multiplex, or passing siteswaps.",
		Extensions:  mcpExposed,
	}, func(_ context.Context, input *struct {
		Pattern string `path:"pattern" maxLength:"256" example:"531" doc:"Siteswap pattern (vanilla, sync like '(4,2x)*', multiplex like '[34]1', or passing like '<3p|3p>')"`
		Repeat  string `query:"repeat" default:"period" example:"full" doc:"How long: period, span (one round of the hands, twice the period when an odd one swaps them), full (the full period, until every prop is back in its hand), or a positive integer number of periods"`
		Beats   int    `query:"beats" minimum:"0" maximum:"2000" example:"24" doc:"Explicit beat count instead of repeat (0 uses repeat)"`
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
		Description: "Converts a solo pattern onto the beats of a polyrhythm (e.g. 4:3 or 3:2) and returns the transformed siteswap.",
		Extensions:  mcpExposed,
	}, func(_ context.Context, input *struct {
		Pattern string `path:"pattern" maxLength:"64" example:"(6x,2x)(4,6x)(4x,0)(6,4)" doc:"The solo siteswap pattern"`
		Rhythm  string `query:"rhythm" required:"true" example:"4:3" doc:"Target polyrhythm as fast:slow (e.g. '3:2', '4:3')"`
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
		Description: "Shifts one hand by a beat to convert a solo async siteswap into sync notation or vice versa.",
		Extensions:  mcpExposed,
	}, func(_ context.Context, input *struct {
		Pattern string `path:"pattern" maxLength:"256" example:"51" doc:"Solo async or sync siteswap pattern (e.g. '51' or '(4,2x)*')"`
	}) (*transformOutput, error) {
		res, err := sss.Slide(input.Pattern)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		return &transformOutput{Body: *res}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "sprung-siteswap",
		Method:      http.MethodGet,
		Path:        "/sprung/{pattern}",
		Summary:     "Make the sprung version of an async pattern",
		Description: "Doubles an async pattern into a sync one with a short dwell time, another prop thrown back and forth along the bottom: 423 is (8,2x)(2x,4)(6x,2x)*. The filler is that prop's throw: 2 (2x) by default, or 4, 6 (6x), ... for the pattern done at the same time as a taller one.",
		Extensions:  mcpExposed,
	}, func(_ context.Context, input *struct {
		Pattern string `path:"pattern" maxLength:"256" example:"423" doc:"A vanilla async siteswap"`
		Filler  int    `query:"filler" default:"2" minimum:"2" maximum:"24" example:"2" doc:"The throw of the extra prop: an even height, crossing when half of it is odd (2x, 4, 6x, 8, ...). Each pair of throws carries half of it more props"`
	}) (*transformOutput, error) {
		res, err := sss.Sprung(input.Pattern, input.Filler)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		return &transformOutput{Body: *res}, nil
	})
	huma.Register(api, huma.Operation{
		OperationID: "desprung-siteswap",
		Method:      http.MethodGet,
		Path:        "/desprung/{pattern}",
		Summary:     "Make the async pattern a sprung one was made from",
		Description: "The inverse of sprung: (8,2x)(2x,4)(6x,2x)* is 423. The filler says which throw is the extra prop's.",
		Extensions:  mcpExposed,
	}, func(_ context.Context, input *struct {
		Pattern string `path:"pattern" maxLength:"256" example:"(8,2x)(2x,4)(6x,2x)*" doc:"A sprung sync siteswap"`
		Filler  int    `query:"filler" default:"2" minimum:"2" maximum:"24" example:"2" doc:"The throw of the extra prop, as sprung says"`
	}) (*transformOutput, error) {
		res, err := sss.Desprung(input.Pattern, input.Filler)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		return &transformOutput{Body: *res}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "rearrange-siteswap",
		Method:      http.MethodGet,
		Path:        "/rearrange/{throws}",
		Summary:     "Put throws in an order that juggles",
		Description: "Orders throws whose average is a whole number into a siteswap, which Marshall Hall's theorem says is always possible: 57391 becomes 97531. The permutation says which throw goes to which beat.",
	}, func(_ context.Context, input *struct {
		Throws string `path:"throws" maxLength:"256" example:"57391" doc:"Vanilla throws, one a beat, not necessarily a siteswap"`
	}) (*rearrangeOutput, error) {
		res, err := sss.Rearrange(input.Throws)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		return &rearrangeOutput{Body: *res}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "prechac-siteswap",
		Method:      http.MethodGet,
		Path:        "/prechac/{pattern}",
		Summary:     "Convert between a siteswap and Prechac notation",
		Description: "Writes a vanilla siteswap juggled by several jugglers throwing in turn in Prechac notation (966 for two is 4.5p 3 3), or reads a Prechac pattern (4.5p 3 3, or PrechacThis's [p(4.5,1,7),p(3,0,3),p(3,0,3)]) as a siteswap.",
		Extensions:  mcpExposed,
	}, func(_ context.Context, input *struct {
		Pattern  string `path:"pattern" maxLength:"512" example:"966" doc:"A vanilla siteswap, or a pattern in Prechac notation"`
		Jugglers int    `query:"jugglers" default:"2" minimum:"2" maximum:"10" example:"2" doc:"How many jugglers share the pattern, unless it starts with its own number (3: ...)"`
	}) (*prechacOutput, error) {
		res, err := sss.Prechac(input.Pattern, input.Jugglers)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity(err.Error())
		}
		return &prechacOutput{Body: *res}, nil
	})

	// The same ladder drawn as text, for printing or pasting.
	huma.Register(api, huma.Operation{
		OperationID: "get-ladder-text",
		Method:      http.MethodGet,
		Path:        "/ladder/{pattern}/text",
		Summary:     "Draw a pattern's ladder diagram as text",
		Description: "Renders an ASCII/Unicode ladder diagram showing each hand's throws and catches over time.",
		Extensions:  mcpExposed,
	}, func(_ context.Context, input *struct {
		Pattern string `path:"pattern" maxLength:"256" example:"531" doc:"The siteswap pattern"`
		Repeat  string `query:"repeat" default:"period" example:"full" doc:"How long: period, span, full, or a positive integer number of periods"`
		Beats   int    `query:"beats" minimum:"0" maximum:"2000" example:"24" doc:"Explicit beat count instead of repeat (0 uses repeat)"`
		Hands   int    `query:"hands" minimum:"1" maximum:"2" default:"2" doc:"Rows per juggler: 1 draws one axis with arcs, 2 a row for each hand"`
		Color   string `query:"color" enum:"none,orbit,prop,height" default:"none" doc:"What to colour the throws by, with ANSI escapes (use 'none' for plain text)"`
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
		Description: "Searches for valid siteswap patterns matching prop count, throw height range, period range, multiplex multiplicity, height filters, structural filters (prime, excited, single_orbit, repeated, sync), and a four-handed passing interface. Range parameters accept a single number ('3'), inclusive bounds ('2-5'), or upper bound ('-5').",
		Extensions:  mcpExposed,
	}, func(ctx context.Context, input *struct {
		Props            int    `query:"props" minimum:"1" maximum:"20" example:"4" doc:"Exact number of props/balls (1-20)"`
		Height           string `query:"height" example:"1-7" doc:"Throw height or range (e.g. '5', '1-7', '-7'). Digits 0-9 or letters a-z for 10-35; defaults to 0 up to max(1, 2*props-1)."`
		Period           string `query:"period" example:"3" doc:"Pattern period or range (e.g. '3', '1-5'). For sync patterns, counts pairs of beats (up to 10); for polyrhythms, counts cycles (up to 3)."`
		Multiplex        string `query:"multiplex" example:"1" doc:"Max simultaneous throws per hand or range (e.g. '1' for vanilla/no multiplex, '2' or '1-2' to allow 2-ball multiplexes)."`
		Rhythm           string `query:"rhythm" example:"3:2" doc:"Generate polyrhythms of this rhythm, faster hand first, up to 7:6; the period then counts cycles (up to 3) and the heights are whole values"`
		ExcludeHeights   string `query:"exclude_heights" example:"1,2" doc:"Comma-separated list of throw heights to exclude (e.g. '0,1,2' to avoid zeros, zips, and holds)"`
		MustHeights      string `query:"must_heights" example:"5,7" doc:"Comma-separated list of throw heights that must appear (repeats require multiple occurrences)"`
		PassingInterface string `query:"passing_interface" example:"pss" doc:"Four-handed passing interface: a symbol per beat of one juggler, p if the prop arriving there is a pass (odd throw), s if a self, ? for either, like pss for the 3-count. Keeps the vanilla patterns compatible with it, matched in any rotation. Fixes the period, which must be odd; leave period out or give the same."`
		Filter           string `query:"filter" example:"prime=only,single_orbit=only" doc:"Filter spec: comma-separated criteria=type pairs. Criteria: prime, excited, single_orbit, repeated, sync. Types: include, exclude, only. Sync patterns like (4x,2x) are excluded unless filter names sync."`
		Sorters          string `query:"sorters" example:"props=asc,excited=asc,notation=asc" doc:"Comma-separated field=dir pairs (e.g. 'difficulty=asc,notation=asc'). Fields: props, period, height, excited, prime, notation, difficulty. Directions: asc, desc."`
		Limit            int    `query:"limit" minimum:"1" maximum:"100000" default:"10000" example:"50" doc:"Maximum number of siteswaps to return, the best ones under sorters when given; if more match, the response is marked truncated. Use small limits like 20-100 for interactive exploration."`
	}) (*generateOutput, error) {
		ctx, cancel := context.WithTimeout(ctx, generateTimeout)
		defer cancel()

		resp := &generateOutput{}
		res, err := sss.GeneratePatternsBounded(ctx, siteswapsvc.GenerateParams{
			Props:            fmt.Sprintf("%d", input.Props),
			Height:           defaultGenerateHeight(input.Height, input.Props),
			Period:           input.Period,
			Multiplex:        input.Multiplex,
			Rhythm:           input.Rhythm,
			ExcludeHeights:   input.ExcludeHeights,
			MustHeights:      input.MustHeights,
			PassingInterface: input.PassingInterface,
			Filters:          input.Filter,
			Sorters:          input.Sorters,
			Limit:            input.Limit,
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
		Description: "Finds a shortest valid transition walk connecting the given vanilla siteswap patterns (which must share the same prop count).",
		Extensions:  mcpExposed,
	}, func(_ context.Context, input *struct {
		Patterns []string `query:"patterns" required:"true" minItems:"1" maxItems:"8" example:"531,441" doc:"Vanilla siteswap patterns with the same prop count (1-8 patterns)"`
		OneWay   bool     `query:"one_way" doc:"Go from the first pattern to the last instead of returning to the starting pattern"`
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
		Description: "Computes a Chinese Postman walk visiting every valid transition edge in the bounded state graph for the given props and max throw height.",
		Extensions:  mcpExposed,
	}, func(_ context.Context, input *struct {
		Props     int    `query:"props" minimum:"1" maximum:"20" example:"3" doc:"Number of props"`
		Height    int    `query:"height" minimum:"0" maximum:"20" example:"5" doc:"Maximum throw height"`
		Multiplex int    `query:"multiplex" minimum:"1" maximum:"10" default:"1" example:"1" doc:"Max multiplex multiplicity (1 for vanilla)"`
		Start     string `query:"start" maxLength:"64" example:"1101" doc:"State bitstring a closed walk starts at (default: ground state)"`
		Open      bool   `query:"open" doc:"Allow the walk to start and end in different states"`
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
		Summary:     "Validate and analyze a siteswap",
		Description: "Parses and validates a siteswap pattern (vanilla, sync, multiplex, passing, or polyrhythm) and returns whether it is valid, prop count, period, max height, prime/excited/single-orbit flags, orbits, entry/exit transitions, and difficulty.",
		Extensions:  mcpExposed,
	}, func(_ context.Context, input *struct {
		Pattern string `path:"pattern" maxLength:"256" example:"531" doc:"The siteswap pattern to validate and analyze (e.g. '531', '441', '(4,2x)*', '[34]1', '<3p|3p>')"`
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
		Description: "Returns nodes (juggling states) and labeled transition edges for all valid patterns up to the given props, max throw height, and multiplex count.",
		Extensions:  mcpExposed,
	}, func(_ context.Context, input *struct {
		Props     int  `query:"props" minimum:"1" maximum:"20" example:"3" doc:"Number of props"`
		Height    int  `query:"height" minimum:"0" maximum:"20" example:"5" doc:"Maximum throw height"`
		Multiplex int  `query:"multiplex" minimum:"1" maximum:"10" default:"1" example:"1" doc:"Max multiplex multiplicity (1 for vanilla)"`
		Sync      bool `query:"sync" example:"false" doc:"Use the solo synchronous state graph (even throw heights, both hands throw together; multiplex is ignored)"`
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
		Description: "Returns the states and transition edges traversed by a specific siteswap pattern.",
		Extensions:  mcpExposed,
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
