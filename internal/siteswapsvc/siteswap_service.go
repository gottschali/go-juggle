// Package siteswapsvc provides the business logic for siteswap operations, for
// the CLI, the API and the browser's wasm module alike. It is apart from
// internal/service, and imports neither the database nor net/http, because
// everything it imports ships in that module.
package siteswapsvc

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"math/rand"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// not really needed, could remove and just call the functions directly?

// SiteswapService provides business logic for siteswap operations
type SiteswapService struct{}

// SiteswapEntry represents a single siteswap entry in the result
type SiteswapEntry struct {
	Siteswap string `json:"siteswap" example:"3" doc:"Siteswap pattern in string representation"`
	Entry    string `json:"entry,omitempty" example:"5" doc:"Entry for an excited siteswap, e.g., 5 for 561"`
	Exit     string `json:"exit,omitempty" example:"3" doc:"Exit for an excited siteswap, e.g., 3 for 561"`
}

// GenerateResult represents the result of generating siteswap patterns
type GenerateResult struct {
	Count          int                  `json:"count" example:"10" doc:"Number of generated siteswaps"`
	Siteswaps      []*siteswap.Siteswap `json:"siteswaps" doc:"List of generated siteswaps with entries"`
	ExcludeHeights string               `json:"exclude_heights" example:"1,2" doc:"Comma-separated list of heights to exclude"`
	Reason         string               `json:"reason,omitempty" example:"must-include heights sum to 9 but 3 props over period 2 sum to 6" doc:"Why no siteswaps were generated, when provably infeasible"`
	Truncated      bool                 `json:"truncated,omitempty" example:"false" doc:"Generation stopped at the requested limit, so further patterns may exist"`
	Order          []string             `json:"order,omitempty" doc:"Notations in sorted order. Only set for streamed generation, where the patterns themselves went out in the batches: a client reorders what it already has instead of receiving every pattern twice."`
}

// NewSiteswapService creates a new SiteswapService
func NewSiteswapService() *SiteswapService {
	return &SiteswapService{}
}

// DiagramParams represents parameters for generating a siteswap diagram
type DiagramParams struct {
	Props  string `json:"props"`
	Height string `json:"height"`
}

// DiagramResult represents the result of generating a diagram
type DiagramResult struct {
	Diagram string `json:"diagram" doc:"a siteswap transition diagram in string representation"`
	Props   int    `json:"props" example:"3" doc:"Number of props"`
	Height  int    `json:"height" example:"5" doc:"Maximum throw height"`
}

// MakeDiagram generates a siteswap state diagram
func (s *SiteswapService) MakeDiagram(params DiagramParams) (*DiagramResult, error) {
	// Validate parameters
	props, err := strconv.Atoi(params.Props)
	if err != nil {
		return nil, fmt.Errorf("invalid props: %s", params.Props)
	}
	h, err := parseHeight(params.Height)
	height := int(h)
	if err != nil {
		return nil, fmt.Errorf("invalid height: %s", params.Height)
	}
	diagram, err := siteswap.Diagram(props, height)
	if err != nil {
		return nil, fmt.Errorf("failed to generate diagram: %w", err)
	}

	return &DiagramResult{
		Diagram: diagram,
		Props:   props,
		Height:  height,
	}, nil
}

// MakeDiagramGrid generates the structured (JSON-friendly) transition diagram
// for the given props/height parameters.
func (s *SiteswapService) MakeDiagramGrid(props, height string) (*siteswap.DiagramGrid, error) {
	p, err := strconv.Atoi(props)
	if err != nil {
		return nil, fmt.Errorf("invalid props: %s", props)
	}
	h, err := strconv.Atoi(height)
	if err != nil {
		return nil, fmt.Errorf("invalid height: %s", height)
	}
	grid, err := siteswap.BuildDiagramGrid(p, h)
	if err != nil {
		return nil, fmt.Errorf("failed to build diagram: %w", err)
	}
	return grid, nil
}

// MakeDiagramPath returns the cells a siteswap pattern traces through the
// transition diagram so a client can highlight it. The diagram is sized from the
// pattern's prop count and the given maximum throw height.
func (s *SiteswapService) MakeDiagramPath(pattern, height string) (*siteswap.DiagramPath, error) {
	ss, err := siteswap.New(pattern)
	if err != nil {
		return nil, fmt.Errorf("invalid pattern: %w", err)
	}
	h, err := strconv.Atoi(height)
	if err != nil {
		return nil, fmt.Errorf("invalid height: %s", height)
	}
	grid, err := siteswap.BuildDiagramGrid(ss.Props, h)
	if err != nil {
		return nil, fmt.Errorf("failed to build diagram: %w", err)
	}
	path, err := grid.PathFor(ss)
	if err != nil {
		return nil, fmt.Errorf("failed to compute path: %w", err)
	}
	return path, nil
}

// MakeLadder returns a pattern's ladder: every throw of every prop over some
// beats. repeat is "period" (or empty), "full" for the full period, or a
// number of periods; beats, when positive, says how many beats instead.
// It is what the ladder diagrams are drawn from.
func (s *SiteswapService) MakeLadder(pattern, repeat string, beats int) (*siteswap.Ladder, error) {
	length, err := siteswap.ParseLadderLength(repeat, beats)
	if err != nil {
		return nil, err
	}
	l, err := siteswap.NewLadder(pattern, length)
	if err != nil {
		return nil, fmt.Errorf("invalid pattern: %w", err)
	}
	return l, nil
}

// TransformResult is the patterns a transformation makes of one, in their
// canonical form, sorted.
type TransformResult struct {
	Siteswaps []*siteswap.Siteswap `json:"siteswaps" nullable:"false" doc:"The patterns it makes, each once"`
}

// Retime moves a pattern onto the beats of a rhythm, 3:2 (siteswap.Retime).
func (s *SiteswapService) Retime(pattern, rhythm string) (*TransformResult, error) {
	r, err := ParseRhythm(rhythm)
	if err != nil {
		return nil, err
	}
	res, err := siteswap.Retime(pattern, r)
	if err != nil {
		return nil, err
	}
	return &TransformResult{Siteswaps: res}, nil
}

// Slide moves one hand of a pattern a beat, between async and sync
// (siteswap.Slide).
func (s *SiteswapService) Slide(pattern string) (*TransformResult, error) {
	res, err := siteswap.Slide(pattern)
	if err != nil {
		return nil, err
	}
	return &TransformResult{Siteswaps: res}, nil
}

// Sprung makes the sprung version of an async pattern, its extra prop thrown
// with filler (siteswap.Sprung); a filler of 0 is the default, 2.
func (s *SiteswapService) Sprung(pattern string, filler int) (*TransformResult, error) {
	f, err := sprungFiller(filler)
	if err != nil {
		return nil, err
	}
	res, err := siteswap.Sprung(pattern, f)
	if err != nil {
		return nil, err
	}
	return &TransformResult{Siteswaps: []*siteswap.Siteswap{res}}, nil
}

// Desprung makes the async pattern a sprung one was made from, the inverse
// of Sprung (siteswap.Desprung).
func (s *SiteswapService) Desprung(pattern string, filler int) (*TransformResult, error) {
	f, err := sprungFiller(filler)
	if err != nil {
		return nil, err
	}
	res, err := siteswap.Desprung(pattern, f)
	if err != nil {
		return nil, err
	}
	return &TransformResult{Siteswaps: []*siteswap.Siteswap{res}}, nil
}

func sprungFiller(filler int) (siteswap.Height, error) {
	switch {
	case filler == 0:
		return siteswap.DefaultSprungFiller, nil
	case filler < 0 || filler > siteswap.MaxThrowHeight:
		return 0, fmt.Errorf("the filler must be a throw from 2 to %d, not %d", siteswap.MaxThrowHeight, filler)
	}
	return siteswap.Height(filler), nil
}

// CompleteParams is a typed prefix and what it may complete to: the
// generator's constraints (props, ranges of period and height, multiplex,
// heights left out, filters), and what only a pattern field asks for.
// Generation's other parameters (must heights, rhythm, passing interface,
// start state, sorters, random) don't apply.
type CompleteParams struct {
	GenerateParams
	Prefix string `json:"prefix"`
	// PeriodMultipleOf keeps periods that are a multiple of it, as a
	// pattern another is derived from by repeats and swaps must have.
	PeriodMultipleOf int `json:"period_multiple_of"`
	// PeriodCoprimeWith keeps periods with no factor in common with it, as
	// a vanilla pattern written in Prechac notation for so many jugglers.
	PeriodCoprimeWith int `json:"period_coprime_with"`
	// Jugglers is how many jugglers a passing pattern has.
	Jugglers int `json:"jugglers"`
}

// CompleteResult is the patterns a prefix completes to, best first.
type CompleteResult struct {
	Patterns []string `json:"patterns"`
	// Complete says the prefix is a pattern already, so suggestions are
	// for going on, not for finishing it.
	Complete bool `json:"complete"`
}

// withMirrored puts ahead of each sync completion the shorter ways to write
// it with *, the beats so far mirrored: (4,2x)* for (4,2x)(2x,4). A cut is
// tried after each pair from what was typed on; one that is a pattern on its
// own would only be doubled.
func withMirrored(prefix string, patterns []string) []string {
	if !strings.HasPrefix(strings.TrimSpace(prefix), "(") {
		return patterns
	}
	out := make([]string, 0, len(patterns))
	for _, pattern := range patterns {
		for i := len(prefix); i < len(pattern); i++ {
			if pattern[i-1] != ')' {
				continue
			}
			if _, err := siteswap.New(pattern[:i]); err == nil {
				continue
			}
			if _, err := siteswap.New(pattern[:i] + "*"); err == nil {
				out = append(out, pattern[:i]+"*")
			}
		}
		out = append(out, pattern)
	}
	return out
}

// CompletePattern returns the siteswaps that begin with a typed prefix and
// meet the constraints (siteswap.Complete), best first. A prefix that is a
// pattern the constraints take already is not offered more of what it ends
// with.
func (s *SiteswapService) CompletePattern(p CompleteParams) (*CompleteResult, error) {
	if min(p.PeriodMultipleOf, p.PeriodCoprimeWith, p.Jugglers, p.Limit) < 0 {
		return nil, fmt.Errorf("completion constraints must not be negative")
	}
	opts := siteswap.CompleteOptions{
		PeriodMultipleOf:  p.PeriodMultipleOf,
		PeriodCoprimeWith: p.PeriodCoprimeWith,
		Jugglers:          p.Jugglers,
	}
	var err error
	if p.Props != "" {
		if opts.Props, err = parseNonNegative(p.Props); err != nil {
			return nil, err
		}
	}
	if p.Period != "" {
		if opts.MinPeriod, opts.MaxPeriod, err = ParsePeriodRange(p.Period); err != nil {
			return nil, fmt.Errorf("invalid period range: %w", err)
		}
	}
	var minHeight siteswap.Height
	if p.Height != "" {
		if minHeight, opts.MaxHeight, err = parseHeightRange(p.Height); err != nil {
			return nil, fmt.Errorf("invalid height range: %w", err)
		}
	}
	if p.Multiplex != "" {
		if opts.Multiplex, err = parseNonNegative(p.Multiplex); err != nil {
			return nil, err
		}
	}
	exclude, err := ParseHeightList(p.ExcludeHeights)
	if err != nil {
		return nil, fmt.Errorf("invalid exclude parameter: %w", err)
	}
	filters, err := ParseFilter(p.Filters)
	if err != nil {
		return nil, fmt.Errorf("invalid filters: %w", err)
	}
	keep, err := s.keepFunc(filters)
	if err != nil {
		return nil, err
	}
	limit := cmp.Or(p.Limit, siteswap.DefaultCompleteLimit)
	// The engine knows props, period, the highest throw and multiplex; the
	// rest is checked on what it finds, so it is asked for more.
	opts.Limit = 4 * limit
	// What the engine searches by, checked again on each suggestion: a sync
	// pattern's * form is a pattern of its own (withMirrored).
	fits := func(ss *siteswap.Siteswap) bool {
		return (opts.Props == 0 || ss.Props == opts.Props) &&
			(opts.MaxHeight == 0 || ss.MaxHeight <= opts.MaxHeight) &&
			opts.AllowsPeriod(ss.Period) && (opts.Multiplex == 0 || ss.Multiplex <= opts.Multiplex)
	}
	// What was typed is done when it is a pattern the field takes. Going on
	// from there, adding again what it ends with goes round in a loop:
	// 55514 then 4, and 4, and 4.
	typed, err := siteswap.New(p.Prefix)
	typedIsPattern := err == nil && fits(typed)
	patterns := []string{}
	seen := map[string]bool{}
	for _, pattern := range withMirrored(p.Prefix, siteswap.Complete(p.Prefix, opts)) {
		if seen[pattern] {
			continue
		}
		seen[pattern] = true
		ss, err := siteswap.New(pattern)
		if err != nil || !fits(ss) || !keep(ss) ||
			(typedIsPattern && strings.HasSuffix(p.Prefix, pattern[len(p.Prefix):])) ||
			slices.ContainsFunc(ss.Heights, func(h siteswap.Height) bool {
				return h < minHeight || slices.Contains(exclude, h)
			}) {
			continue
		}
		if patterns = append(patterns, pattern); len(patterns) == limit {
			break
		}
	}
	return &CompleteResult{Patterns: patterns, Complete: typedIsPattern}, nil
}

// RearrangeResult is throws put in an order that juggles.
type RearrangeResult struct {
	Throws      []siteswap.Height `json:"throws" nullable:"false" example:"[5,7,3,9,1]" doc:"The throws as given"`
	Siteswap    siteswap.Siteswap `json:"siteswap" doc:"The throws in an order that juggles, in its canonical rotation: 97531 for 57391"`
	Permutation []int             `json:"permutation" nullable:"false" example:"[3,1,0,2,4]" doc:"Where each beat's throw comes from: beat i of the siteswap throws throws[permutation[i]]"`
}

// Rearrange puts throws whose average is a whole number in an order that
// juggles (siteswap.Rearrange).
func (s *SiteswapService) Rearrange(throws string) (*RearrangeResult, error) {
	heights, err := siteswap.ParseHeights(throws)
	if err != nil {
		return nil, err
	}
	v, perm, err := siteswap.Rearrange(heights...)
	if err != nil {
		return nil, err
	}
	return &RearrangeResult{Throws: heights, Siteswap: *v.Dump(), Permutation: perm}, nil
}

// PrechacResult is a symmetric passing pattern in Prechac notation and as
// a siteswap.
type PrechacResult struct {
	Prechac  string             `json:"prechac" example:"4.5p 3 3" doc:"The pattern in Prechac notation: what each juggler throws, heights in their own beats, p marking a pass (p2 one two jugglers on), after the number of jugglers unless that is two (3: ...)"`
	Jugglers int                `json:"jugglers" example:"2" doc:"How many jugglers share it"`
	Props    int                `json:"props" example:"7" doc:"How many props all the jugglers juggle together"`
	Words    []string           `json:"words,omitempty" example:"[\"double pass\",\"self\",\"self\"]" doc:"What jugglers call its throws, for two jugglers taking turns: double pass, self, self for 4.5p 3 3"`
	Siteswap *siteswap.Siteswap `json:"siteswap,omitempty" doc:"The same pattern as a siteswap: vanilla when the jugglers take turns, 966 for 4.5p 3 3, passing when they throw together. Absent when they throw a fraction of a beat apart, which only Prechac notation writes"`
}

// maxPrechacJugglers bounds the jugglers a Prechac pattern is read for.
const maxPrechacJugglers = 10

// Prechac turns a pattern into Prechac notation, or Prechac notation into a
// siteswap, for a number of jugglers: a vanilla siteswap, 966, juggled by
// them taking turns is 4.5p 3 3, and a Prechac pattern, 4.5p 3 3 or
// PrechacThis's [p(4.5,1,7),p(3,0,3),p(3,0,3)], is read as it is
// (siteswap.ParsePrechac), its own number of jugglers (3: ...) counting.
func (s *SiteswapService) Prechac(pattern string, jugglers int) (*PrechacResult, error) {
	if jugglers < 2 || jugglers > maxPrechacJugglers {
		return nil, fmt.Errorf("jugglers must be between 2 and %d, not %d", maxPrechacJugglers, jugglers)
	}
	var p *siteswap.Prechac
	if v, err := siteswap.NewVanilla(pattern); err == nil {
		if p, err = v.Prechac(jugglers); err != nil {
			return nil, err
		}
	} else if p, err = siteswap.ParsePrechac(pattern, jugglers); err != nil {
		return nil, err
	}
	facts, err := siteswap.New(p.String())
	if err != nil {
		return nil, err
	}
	res := &PrechacResult{Prechac: p.String(), Jugglers: p.Jugglers, Props: facts.Props, Words: p.Words()}
	if res.Siteswap, err = p.Siteswap(); err != nil && !errors.Is(err, siteswap.ErrPrechacBetweenBeats) {
		return nil, err
	}
	return res, nil
}

// MakeLadderText draws a pattern's ladder as text, to print or copy:
// hands is the rows per juggler (1 or 2, 0 for 2) and color what the throws
// are coloured by with ANSI escapes (orbit, prop, height; empty for none).
func (s *SiteswapService) MakeLadderText(pattern, repeat string, beats, hands int, color string) (string, error) {
	style, err := siteswap.ParseLadderText(hands, color)
	if err != nil {
		return "", err
	}
	l, err := s.MakeLadder(pattern, repeat, beats)
	if err != nil {
		return "", err
	}
	return l.Text(style), nil
}

// PatternStep is one move of the Siteswap Explorer: repeating a pattern, or
// swapping the landing sites of two of its throws.
type PatternStep struct {
	Type   string `json:"type" enum:"repeat,swap" doc:"Repeat the pattern k times, or swap the landing sites of two throws"`
	K      int    `json:"k" doc:"How many times the pattern is repeated, for a repeat"`
	From   int    `json:"from" doc:"Beat of the throw that takes over the other's landing site, for a swap"`
	To     int    `json:"to" doc:"Beat of the other throw, for a swap"`
	Before string `json:"before" example:"531" doc:"The pattern the step starts from"`
	Raw    string `json:"raw" example:"315" doc:"The direct result, with the throws still on the beats they were on"`
	After  string `json:"after" example:"531" doc:"The result in canonical rotation"`
}

// stepSwap is the kind of a step or an edge that swaps landing sites.
const stepSwap = "swap"

func patternStep(st siteswap.DeriveStep) PatternStep {
	info := PatternStep{Type: stepSwap, From: st.From, To: st.To}
	if st.Repeat {
		info = PatternStep{Type: "repeat", K: st.K}
	}
	info.Before, info.Raw, info.After = st.Before.String(), st.Raw.String(), st.After.String()
	return info
}

// SwapPatternSites swaps the landing sites of the throws at beats from and to.
func (s *SiteswapService) SwapPatternSites(pattern string, from, to int) (*PatternStep, error) {
	p, err := siteswap.NewVanilla(pattern)
	if err != nil {
		return nil, fmt.Errorf("invalid pattern: %w", err)
	}
	raw, err := p.Swap(from, to)
	if err != nil {
		return nil, err
	}
	after, err := raw.RotationNormalized()
	if err != nil {
		return nil, err
	}
	step := patternStep(siteswap.DeriveStep{From: from, To: to, Before: p, Raw: raw, After: after})
	return &step, nil
}

// RepeatPattern repeats a pattern k times in a row. With k = 1 it is the
// pattern in canonical rotation, keeping its period.
func (s *SiteswapService) RepeatPattern(pattern string, k int) (*PatternStep, error) {
	p, err := siteswap.NewVanilla(pattern)
	if err != nil {
		return nil, fmt.Errorf("invalid pattern: %w", err)
	}
	if k < 1 || k*p.Period() > siteswap.MaxThrowHeight {
		return nil, fmt.Errorf("cannot repeat a pattern of period %d %d times", p.Period(), k)
	}
	raw := p.Repeat(k)
	after, err := raw.RotationNormalized()
	if err != nil {
		return nil, err
	}
	step := patternStep(siteswap.DeriveStep{Repeat: true, K: k, Before: p, Raw: raw, After: after})
	return &step, nil
}

// DeriveResult is a derivation of one pattern from another.
type DeriveResult struct {
	Steps []PatternStep `json:"steps" doc:"Repeat and swap steps from the start pattern to the target"`
}

// DeriveSteps derives target from root as repeat and swap steps: the root is
// repeated to the target's period, then follows the shortest chain of swaps.
func (s *SiteswapService) DeriveSteps(target, root string) (*DeriveResult, error) {
	t, err := siteswap.NewVanilla(target)
	if err != nil {
		return nil, fmt.Errorf("invalid target: %w", err)
	}
	r, err := siteswap.NewVanilla(root)
	if err != nil {
		return nil, fmt.Errorf("invalid start pattern: %w", err)
	}
	steps, err := siteswap.DeriveSteps(t, r)
	if err != nil {
		return nil, err
	}
	res := &DeriveResult{Steps: make([]PatternStep, len(steps))}
	for i, st := range steps {
		res.Steps[i] = patternStep(st)
	}
	return res, nil
}

// PatternEdgeInfo joins two patterns of the explorer's graph.
type PatternEdgeInfo struct {
	A    string `json:"a" doc:"The lesser pattern of the pair"`
	B    string `json:"b"`
	Kind string `json:"kind" enum:"swap,repeat"`
}

// FilledGraph is the Siteswap Explorer's pattern graph.
type FilledGraph struct {
	Nodes          []string          `json:"nodes" doc:"Patterns in canonical rotation, shortest period first"`
	Edges          []PatternEdgeInfo `json:"edges"`
	SkippedPeriods []int             `json:"skipped_periods" doc:"Periods left out for being too large to enumerate"`
	Cap            int               `json:"cap" doc:"Highest period that was filled"`
}

// FillPatternGraph completes the explorer's graph: every pattern with root's
// props and a multiple of its period (up to a cap), and the swaps and repeats
// that join them. present are the patterns already in the graph.
func (s *SiteswapService) FillPatternGraph(root string, present []string) (*FilledGraph, error) {
	r, err := siteswap.NewVanilla(root)
	if err != nil {
		return nil, fmt.Errorf("invalid start pattern: %w", err)
	}
	have := make([]*siteswap.VanillaSiteswap, 0, len(present))
	for _, name := range present {
		p, err := siteswap.NewVanilla(name)
		if err != nil {
			return nil, fmt.Errorf("invalid pattern %q: %w", name, err)
		}
		have = append(have, p)
	}
	g, err := siteswap.FillPatternGraph(r, have)
	if err != nil {
		return nil, err
	}
	res := &FilledGraph{
		Nodes:          g.Nodes,
		Edges:          make([]PatternEdgeInfo, len(g.Edges)),
		SkippedPeriods: g.SkippedPeriods,
		Cap:            g.Cap,
	}
	if res.SkippedPeriods == nil {
		res.SkippedPeriods = []int{}
	}
	for i, e := range g.Edges {
		res.Edges[i] = PatternEdgeInfo{A: e.A, B: e.B, Kind: string(e.Kind)}
	}
	return res, nil
}

// maxGraphStates caps the state graph the HTTP API will build in one
// request. The graph grows as choose(height, props), and everything about a
// response grows with it: at 12870 states (8 props, height 16) the JSON is
// already ~5 MB and the build holds ~28 MB, while the parameters the schema
// otherwise accepts (10 props, height 20) reach 184756 states, two orders of
// magnitude of JSON and hundreds of megabytes of heap -- per request, on an
// endpoint that needs no account. The browser builds the same graphs through
// the wasm module without this cap, because there the memory spent is the
// user's own.
const maxGraphStates = 20000

// maxDiagramCells caps the transition-diagram endpoints, which cost
// quadratically rather than linearly: BuildDiagramGrid fills a
// states-by-states grid, so the cells grow as the square of the state
// count. maxGraphStates would be the wrong budget for them -- the 12870
// states it allows is 165 million cells, several gigabytes, which is slow
// enough to look like a hang.
//
// 100000 cells is about 316 states, in the same range as the frontend's
// own LARGE_STATE_GRAPH (300, see apps/web/src/lib/stateGraphSize.ts),
// above which it won't draw a graph without being asked. A diagram is
// rendered as a table of these cells and read by a human, so nothing
// legible is being refused.
const maxDiagramCells = 100_000

// ErrGraphTooLarge is returned for parameters whose state graph, or
// transition diagram, is too big to build in one request.
var ErrGraphTooLarge = errors.New("the state graph for these parameters is too large to build in one request")

// checkGraphSize reports whether a graph for these parameters is small
// enough to build. multiplex states are a superset of the vanilla ones, so
// the vanilla count is scaled by it to stay a conservative over-estimate
// rather than an undercount.
func checkGraphSize(props int, height siteswap.Height, multiplex int) error {
	if multiplex < 1 {
		multiplex = 1
	}
	states := siteswap.NumStates(props, height)
	if states*multiplex > maxGraphStates {
		return fmt.Errorf("%w: %d props and height %d give %d states, the limit is %d",
			ErrGraphTooLarge, props, int(height), states, maxGraphStates)
	}
	return nil
}

// checkDiagramSize is checkGraphSize for the transition-diagram endpoints,
// whose cost is the square of the state count. See maxDiagramCells.
func checkDiagramSize(props int, height siteswap.Height) error {
	states := siteswap.NumStates(props, height)
	// Compared in float64 to keep states*states from overflowing on the
	// parameters the schema still accepts (184756 states squared is well
	// past a 32-bit int, and the multiplication is the thing being
	// guarded).
	if float64(states)*float64(states) > float64(maxDiagramCells) {
		return fmt.Errorf("%w: %d props and height %d give %d states, a %d-cell diagram, the limit is %d cells",
			ErrGraphTooLarge, props, int(height), states, states*states, maxDiagramCells)
	}
	return nil
}

// MakeGraphJSONBounded is MakeGraphJSON with a cap on the size of the graph
// it will build, for the HTTP API. See maxGraphStates.
func (s *SiteswapService) MakeGraphJSONBounded(props, height, multiplex string) (*siteswap.GraphJSON, error) {
	p, err := parseNonNegative(props)
	if err != nil {
		return nil, err
	}
	h, err := parseHeight(height)
	if err != nil {
		return nil, fmt.Errorf("invalid height: %w", err)
	}
	m, err := parseNonNegative(multiplex)
	if err != nil {
		return nil, fmt.Errorf("invalid multiplex: %w", err)
	}
	if err := checkGraphSize(p, h, m); err != nil {
		return nil, err
	}
	return s.MakeGraphJSON(props, height, multiplex)
}

// MakeSyncGraphJSONBounded is MakeSyncGraphJSON with the cap of
// MakeGraphJSONBounded, for the HTTP API.
func (s *SiteswapService) MakeSyncGraphJSONBounded(props, height string) (*siteswap.GraphJSON, error) {
	p, err := parseNonNegative(props)
	if err != nil {
		return nil, err
	}
	h, err := parseHeight(height)
	if err != nil {
		return nil, fmt.Errorf("invalid height: %w", err)
	}
	if states := siteswap.NumSyncStates(p, h); states > maxGraphStates {
		return nil, fmt.Errorf("%w: %d sync props and height %d give %d states, the limit is %d",
			ErrGraphTooLarge, p, h, states, maxGraphStates)
	}
	return s.MakeSyncGraphJSON(props, height)
}

// MakeDiagramBounded is MakeDiagram with the same cap, for the HTTP API.
func (s *SiteswapService) MakeDiagramBounded(params DiagramParams) (*DiagramResult, error) {
	p, err := parseNonNegative(params.Props)
	if err != nil {
		return nil, err
	}
	h, err := parseHeight(params.Height)
	if err != nil {
		return nil, fmt.Errorf("invalid height: %w", err)
	}
	if err := checkDiagramSize(p, h); err != nil {
		return nil, err
	}
	return s.MakeDiagram(params)
}

// MakeDiagramGridBounded is MakeDiagramGrid with the same cap, for the HTTP
// API.
func (s *SiteswapService) MakeDiagramGridBounded(props, height string) (*siteswap.DiagramGrid, error) {
	p, err := parseNonNegative(props)
	if err != nil {
		return nil, err
	}
	h, err := parseHeight(height)
	if err != nil {
		return nil, fmt.Errorf("invalid height: %w", err)
	}
	if err := checkDiagramSize(p, h); err != nil {
		return nil, err
	}
	return s.MakeDiagramGrid(props, height)
}

// MakeDiagramPathBounded is MakeDiagramPath with the diagram cap, for the
// HTTP API. The state count comes from the pattern's own prop count, so
// the parameters have to be read before the size is known.
func (s *SiteswapService) MakeDiagramPathBounded(pattern, height string) (*siteswap.DiagramPath, error) {
	ss, err := siteswap.New(pattern)
	if err != nil {
		return nil, fmt.Errorf("invalid pattern: %w", err)
	}
	h, err := parseHeight(height)
	if err != nil {
		return nil, fmt.Errorf("invalid height: %w", err)
	}
	if err := checkDiagramSize(ss.Props, h); err != nil {
		return nil, err
	}
	return s.MakeDiagramPath(pattern, height)
}

// GeneratePatternsBounded rejects open-ended or oversized ranges before
// delegating to the generator. It is used by the HTTP API, while the CLI can
// keep using GeneratePatterns for its more permissive range syntax.
func (s *SiteswapService) GeneratePatternsBounded(ctx context.Context, params GenerateParams) (*GenerateResult, error) {
	params, _, err := withPassingInterface(params)
	if err != nil {
		return nil, err
	}
	if _, err := parseStrictIntInRange(params.Props, 1, 20); err != nil {
		return nil, fmt.Errorf("invalid props: %w", err)
	}
	if _, _, err := ParseBoundedRange(params.Height, 0, 20); err != nil {
		return nil, fmt.Errorf("invalid height range: %w", err)
	}
	_, maxPeriod, err := ParseBoundedRange(params.Period, 1, 20)
	if err != nil {
		return nil, fmt.Errorf("invalid period range: %w", err)
	}
	if params.Rhythm != "" {
		r, err := ParseRhythm(params.Rhythm)
		if err != nil {
			return nil, err
		}
		if r.Fast > maxPolyFast || maxPeriod > maxPolyCycles {
			return nil, fmt.Errorf("polyrhythms are generated up to %d:%d and %d cycles",
				maxPolyFast, maxPolyFast-1, maxPolyCycles)
		}
	}
	// A sync pattern of n pairs is generated from vanilla ones of 2n beats.
	// An unreadable filter is reported by generate.
	if filters, err := ParseFilter(params.Filters); err == nil && params.Rhythm == "" &&
		syncMode(filters) != FilterExclude && maxPeriod > maxSyncPeriod {
		return nil, fmt.Errorf("invalid period range: sync periods go up to %d pairs", maxSyncPeriod)
	}
	return s.generate(ctx, params, nil)
}

// MakeGraphJSON generates a structured siteswap state graph (nodes + edges)
// for the given props/height/multiplex parameters.
func (s *SiteswapService) MakeGraphJSON(props, height, multiplex string) (*siteswap.GraphJSON, error) {
	p, err := parseNonNegative(props)
	if err != nil {
		return nil, err
	}
	h, err := parseHeight(height)
	if err != nil {
		return nil, fmt.Errorf("invalid height: %w", err)
	}
	m, err := parseNonNegative(multiplex)
	if err != nil {
		return nil, fmt.Errorf("invalid multiplex: %w", err)
	}
	graph := siteswap.NewFullGraph(p, h, m)
	result := graph.JSON()
	return &result, nil
}

// MakeSyncGraphJSON generates the structured state graph (nodes + edges) of
// solo sync patterns with the given props and throws up to the given height.
func (s *SiteswapService) MakeSyncGraphJSON(props, height string) (*siteswap.GraphJSON, error) {
	p, err := parseNonNegative(props)
	if err != nil {
		return nil, err
	}
	h, err := parseHeight(height)
	if err != nil {
		return nil, fmt.Errorf("invalid height: %w", err)
	}
	result := siteswap.NewSyncGraph(p, h).JSON()
	return &result, nil
}

// MakeGraphForPatternJSON generates a structured state graph (nodes + edges)
// for the given siteswap pattern.
func (s *SiteswapService) MakeGraphForPatternJSON(pattern string, compress bool) (*siteswap.GraphJSON, error) {
	ss, err := siteswap.New(pattern)
	if err != nil {
		return nil, fmt.Errorf("invalid pattern: %w", err)
	}
	graph := siteswap.NewStateGraph(ss)
	if compress {
		graph.CompressEdges()
	}
	result := graph.JSON()
	return &result, nil
}

// MakeGraph generates a siteswap state graph
func (s *SiteswapService) MakeGraph(props, height, multiplex string) (string, error) {
	// Validate parameters
	p, err := parseNonNegative(props)
	if err != nil {
		return "", err
	}
	h, err := parseHeight(height)
	if err != nil {
		return "", fmt.Errorf("invalid height: %w", err)
	}
	m, err := parseNonNegative(multiplex)
	if err != nil {
		return "", fmt.Errorf("invalid multiplex: %w", err)
	}
	diagram := siteswap.NewFullGraph(p, h, m)
	return diagram.Digraph(), nil
}

// MakeGraphForPattern generates a siteswap state graph for a specific pattern.
// The nodes are the states in the pattern connected by the height of the throws.
func (s *SiteswapService) MakeGraphForPattern(pattern string, compress bool) (string, error) {
	ss, err := siteswap.New(pattern)
	if err != nil {
		return "", fmt.Errorf("invalid pattern: %w", err)
	}
	diagram := siteswap.NewStateGraph(ss)
	if compress {
		diagram.CompressEdges()
	}
	return diagram.Digraph(), nil
}

func parseStrictIntInRange(value string, minAllowed, maxAllowed int) (int, error) {
	n, err := strconv.Atoi(strings.TrimSpace(value))
	if err != nil {
		return 0, fmt.Errorf("invalid integer: %s", value)
	}
	if n < minAllowed || n > maxAllowed {
		return 0, fmt.Errorf("must be between %d and %d", minAllowed, maxAllowed)
	}
	return n, nil
}

// vanillaOnly narrows keep to the vanilla patterns: the sync generator
// checks heights itself, and throwCounts cannot read sync notation.
func vanillaOnly(keep func(*siteswap.Siteswap) bool) func(*siteswap.Siteswap) bool {
	return func(ss *siteswap.Siteswap) bool { return ss.Flags.Sync || keep(ss) }
}

// withoutSync drops the sync criterion: a polyrhythm is never a sync
// pattern, so with a rhythm it would only empty the result.
func withoutSync(specs []FilterSpec) []FilterSpec {
	return slices.DeleteFunc(slices.Clone(specs), func(spec FilterSpec) bool {
		return spec.Criteria == criteriaSync
	})
}

// syncMode is what the filters ask of sync patterns. Unlike the other
// criteria, sync patterns come from a search of their own, so one the
// filters leave out is excluded: generating stays vanilla unless asked.
func syncMode(specs []FilterSpec) FilterType {
	for _, spec := range specs {
		if spec.Criteria == criteriaSync {
			return FilterType(spec.Type)
		}
	}
	return FilterExclude
}

// The largest polyrhythms the HTTP API generates: the faster hand's throws
// a cycle, and the cycles.
const (
	maxPolyFast   = 7
	maxPolyCycles = 3
)

// ParseRhythm reads a rhythm, 3:2, faster first; the generator reduces it.
func ParseRhythm(s string) (siteswap.Polyrhythm, error) {
	a, b, ok := strings.Cut(strings.TrimSpace(s), ":")
	fast, err1 := strconv.Atoi(strings.TrimSpace(a))
	slow, err2 := strconv.Atoi(strings.TrimSpace(b))
	if !ok || err1 != nil || err2 != nil || fast < 1 || slow < 1 || fast == slow {
		return siteswap.Polyrhythm{}, fmt.Errorf("invalid rhythm: %q (write it as 3:2)", s)
	}
	if fast < slow {
		fast, slow = slow, fast
	}
	return siteswap.Polyrhythm{Fast: fast, Slow: slow}, nil
}

// maxSyncPeriod is the longest sync period, in pairs, the HTTP API
// generates: each takes vanilla patterns of twice as many beats.
const maxSyncPeriod = 10

// GenerateParams represents parameters for generating siteswap patterns
type GenerateParams struct {
	Props          string `json:"props"`
	Period         string `json:"period"`
	Height         string `json:"height"`
	Multiplex      string `json:"multiplex"`
	StartState     string `json:"start_state"`
	ExcludeHeights string `json:"exclude_heights"`
	MustHeights    string `json:"must_heights"`
	// PassingInterface, like pss, keeps the patterns that juggled four
	// handed have an interface it matches (siteswap.PassingInterface): a
	// symbol per beat, p for a pass, s for a self, ? for either. It fixes
	// the period, which it fills in when it is empty.
	PassingInterface string `json:"passing_interface"`
	// Rhythm, as 3:2, generates the polyrhythms of that rhythm instead,
	// with the period counted in cycles of it and the heights its whole
	// values (ADR 0006).
	Rhythm         string `json:"rhythm"`
	Filters        string `json:"filters"`
	DisableEntries bool   `json:"disable_entries"`
	Sorters        string `json:"sorters"`
	// Limit caps how many patterns are produced; generation stops once it is
	// reached and the result is marked Truncated. 0 means no limit.
	Limit int `json:"limit"`
	// Random returns one matching pattern instead of the list. Plain vanilla
	// requests draw random patterns in time linear in the period until one
	// fits (siteswap.RandomVanilla): quick, but not uniform over the
	// matches. When that finds nothing, and for sync, multiplex, start
	// states and polyrhythms, every match is visited and one is chosen
	// uniformly (only the winner is kept, so memory stays flat). Limit is
	// ignored, since a cut-off would favour the patterns found first.
	Random bool `json:"random"`
}

// GeneratePatterns generates siteswap patterns based on the given parameters
func (s *SiteswapService) GeneratePatterns(params GenerateParams) (*GenerateResult, error) {
	return s.generate(context.Background(), params, nil)
}

// GeneratePatternsStream generates the same patterns as GeneratePatterns, but
// hands them to emit in batches as they are found instead of only at the end,
// so a caller can show partial results while a long search is still running.
// Returning false from emit stops generation.
//
// The patterns travel in the batches only: the returned GenerateResult leaves
// Siteswaps empty and reports the sort order in Order, so a client reorders
// what it already received rather than receiving everything a second time.
func (s *SiteswapService) GeneratePatternsStream(
	params GenerateParams, emit func([]*siteswap.Siteswap) bool,
) (*GenerateResult, error) {
	if emit == nil {
		return nil, fmt.Errorf("generate stream: emit function must not be nil")
	}
	return s.generate(context.Background(), params, emit)
}

// generate is the shared body of GeneratePatterns and GeneratePatternsStream.
// A nil emit collects everything into the result instead of streaming it.
func (s *SiteswapService) generate(
	ctx context.Context, params GenerateParams, emit func([]*siteswap.Siteswap) bool,
) (*GenerateResult, error) {
	params, passing, err := withPassingInterface(params)
	if err != nil {
		return nil, err
	}
	filters, err := ParseFilter(params.Filters)
	if err != nil {
		return nil, fmt.Errorf("invalid filters: %w", err)
	}
	if params.Rhythm != "" {
		filters = withoutSync(filters)
	}
	sorters, err := parseSortSpec(params.Sorters)
	if err != nil {
		return nil, fmt.Errorf("invalid sorting spec: %w", err)
	}
	if params.Limit < 0 {
		return nil, fmt.Errorf("invalid limit: %d must not be negative", params.Limit)
	}
	props, err := parseNonNegative(params.Props)
	if err != nil {
		return nil, err
	}
	// An omitted multiplex parameter means plain (non-multiplex) throws.
	multiplexStr := params.Multiplex
	if multiplexStr == "" {
		multiplexStr = "1"
	}
	multiplex, err := parseNonNegative(multiplexStr)
	if err != nil {
		return nil, err
	}
	var startState *siteswap.State
	if params.StartState != "" {
		s, err := siteswap.NewMultiplexState(params.StartState)
		if err != nil {
			return nil, fmt.Errorf("invalid start state: %w", err)
		}
		startState = &s
	}

	minPeriod, maxPeriod, err := ParsePeriodRange(params.Period)
	if err != nil {
		return nil, fmt.Errorf("invalid period range: %w", err)
	}

	minHeight, maxHeight, err := parseHeightRange(params.Height)
	if err != nil {
		return nil, fmt.Errorf("invalid height range: %w", err)
	}

	// Parse exclude heights
	excludeHeights := []siteswap.Height{}
	if excludeStr := params.ExcludeHeights; excludeStr != "" {
		excludeHeights, err = ParseHeightList(excludeStr)
		if err != nil {
			return nil, fmt.Errorf("invalid exclude parameter: %w", err)
		}
	}

	// Create allowed heights list
	allowed := s.allowedHeights(minHeight, maxHeight, excludeHeights)

	// Parse must-include heights (a multiset; repeats mean required counts)
	mustHeights := []siteswap.Height{}
	if mustStr := params.MustHeights; mustStr != "" {
		mustHeights, err = ParseHeightList(mustStr)
		if err != nil {
			return nil, fmt.Errorf("invalid must parameter: %w", err)
		}
	}

	syncFilter := syncMode(filters)
	if syncFilter != FilterExclude && startState != nil {
		return nil, fmt.Errorf("a start state is for vanilla patterns only: exclude sync ones")
	}
	if passing != nil && (syncFilter != FilterExclude || params.Rhythm != "" || multiplex > 1) {
		return nil, fmt.Errorf("a passing interface is for vanilla patterns only: no sync, polyrhythm or multiplex throws")
	}
	// The must-include checks count throws and their sum per period, of
	// which a sync pair has two.
	beats := maxPeriod
	if syncFilter != FilterExclude {
		beats = 2 * maxPeriod
	}
	if r, err := ParseRhythm(params.Rhythm); err == nil {
		// a cycle is 2·fast beats, which bounds its throws and their sum
		beats = 2 * r.Fast * maxPeriod
	}

	// Detect provably-unsatisfiable must combinations early and return an empty
	// result carrying the reason, instead of searching and finding nothing.
	if reason := mustInfeasibilityReason(props, beats, multiplex, allowed, mustHeights); reason != "" {
		return &GenerateResult{Siteswaps: []*siteswap.Siteswap{}, Count: 0, Reason: reason}, nil
	}

	keep, err := s.keepFunc(filters)
	if err != nil {
		return nil, err
	}
	// A random pick is made over the whole search, so nothing is streamed
	// while it runs; the one pattern goes out at the end.
	collectEmit, limit := emit, params.Limit
	if params.Random {
		collectEmit, limit = nil, 0
	}
	out := newCollector(ctx, keep, limit, collectEmit)
	if params.Random {
		out.sample = rand.Intn
		// Most requests need no search at all: draw a pattern and see
		// whether it fits. Only when none does within the budget (tight
		// constraints, or nothing matching) does the full search decide.
		if syncFilter == FilterExclude && params.Rhythm == "" && multiplex <= 1 && startState == nil &&
			passing == nil &&
			sampleVanilla(out, props, minPeriod, maxPeriod, maxHeight, allowed, mustHeights) {
			return finishRandom(out, sorters, emit), nil
		}
	} else if emit == nil && params.Limit > 0 && len(sorters) > 0 {
		out.rankBeforeLimit(sorters)
	}

	if params.Rhythm != "" {
		r, err := ParseRhythm(params.Rhythm)
		if err != nil {
			return nil, err
		}
		if multiplex > 1 || startState != nil {
			return nil, fmt.Errorf("polyrhythms are generated without multiplex throws or a start state")
		}
		g := siteswap.NewPolyGenerator(r, props, minPeriod, maxHeight).
			WithCycleRange(minPeriod, maxPeriod).
			WithHeights(allowed).
			WithMustHeights(mustHeights).
			WithPatternFunc(out.add).
			WithStop(out.halted)
		if _, err := g.Generate(); err != nil {
			return nil, fmt.Errorf("failed to generate polyrhythms: %w", err)
		}
		syncFilter = FilterOnly // and nothing else
	} else if syncFilter != FilterOnly {
		if err := generateVanilla(out, props, multiplex, minPeriod, maxPeriod, minHeight, maxHeight,
			allowed, mustHeights, passing, startState, filters); err != nil {
			return nil, err
		}
	}
	if syncFilter != FilterExclude && params.Rhythm == "" && !out.stopped {
		g := siteswap.NewSyncGenerator(props, minPeriod, maxHeight).
			WithPeriodRange(minPeriod, maxPeriod).
			WithHeights(allowed).
			WithMustHeights(mustHeights).
			WithMultiplex(multiplex).
			WithPatternFunc(out.add).
			WithStop(out.halted)
		if _, err := g.Generate(); err != nil {
			return nil, fmt.Errorf("failed to generate sync siteswaps: %w", err)
		}
	}

	// A search the caller gave up on has no result worth sorting and
	// returning: reporting what it happened to reach before the context
	// ended would pass a partial answer off as a complete one.
	if out.canceled {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
	}

	// always add a tiebreaker
	sorters = append(sorters, sortByNotation)
	if params.Random {
		return finishRandom(out, sorters, emit), nil
	}
	return out.result(sorters), nil
}

// randomDraws is how many random patterns sampleVanilla tries before it
// gives the search up to the exhaustive one. A draw costs about as much as
// one pattern of the search, so this stays cheap next to even a small
// search, while loose constraints are met within a few draws.
const randomDraws = 2000

// sampleVanilla draws random vanilla patterns (siteswap.RandomVanilla)
// until one passes everything the collector and the height constraints ask
// of it, and puts it into out. It reports whether one did. The period is
// drawn in proportion to how many patterns it has, and each draw costs time
// linear in it.
func sampleVanilla(
	out *collector, props, minPeriod, maxPeriod int, maxHeight siteswap.Height,
	allowed, mustHeights []siteswap.Height,
) bool {
	fits := func(ss *siteswap.Siteswap) bool {
		return allowedHeightsFunc(allowed)(ss) && mustHeightsFunc(mustHeights)(ss)
	}
	// The period is drawn in proportion to how many patterns it has, or the
	// few of period 1 would be picked as often as the many of period 7.
	weights := siteswap.VanillaPeriodWeights(props, maxHeight, maxPeriod)
	total := 0.0
	for p := minPeriod; p <= maxPeriod && weights != nil; p++ {
		total += weights[p]
	}
	if total <= 0 {
		weights = nil
	}
	for range randomDraws {
		if out.halted() {
			return false
		}
		period := minPeriod + rand.Intn(maxPeriod-minPeriod+1)
		if weights != nil {
			period = drawWeighted(weights, minPeriod, total)
		}
		v, ok := siteswap.RandomVanilla(props, period, maxHeight, rand.Intn)
		if !ok {
			continue
		}
		ss := v.Dump()
		if fits(ss) && out.keep(ss) {
			out.add(ss)
			return !out.canceled
		}
	}
	return false
}

// drawWeighted picks a period in [lo, len(weights)) with probability
// proportional to its weight; total is the sum of those weights.
func drawWeighted(weights []float64, lo int, total float64) int {
	u := rand.Float64() * total
	for p := lo; p < len(weights); p++ {
		if u < weights[p] {
			return p
		}
		u -= weights[p]
	}
	return len(weights) - 1
}

// finishRandom packages the pick the collector holds. A stream gets it as
// one batch with the summary only naming its order, as a stream does.
func finishRandom(out *collector, sorters []compare, emit func([]*siteswap.Siteswap) bool) *GenerateResult {
	res := out.result(sorters)
	if emit == nil {
		return res
	}
	if len(res.Siteswaps) > 0 && !emit(res.Siteswaps) {
		return res
	}
	res.Order = make([]string, len(res.Siteswaps))
	for i, ss := range res.Siteswaps {
		res.Order[i] = ss.Notation
	}
	res.Siteswaps = nil
	return res
}

// generateVanilla hands the vanilla patterns, multiplex ones included, to
// out, picking the producer that suits the parameters.
func generateVanilla(
	out *collector, props, multiplex, minPeriod, maxPeriod int, minHeight, maxHeight siteswap.Height,
	allowed, mustHeights []siteswap.Height, passing siteswap.PassingInterface,
	startState *siteswap.State, filters []FilterSpec,
) error {
	switch search, usePrimeSearch := primeSearchFor(
		props, maxHeight, minPeriod, maxPeriod, allowed, filters,
	); {
	case multiplex > 1:
		// Multiplex generation honors only the max height and is not
		// instrumented for the must-multiset, so both are checked per pattern.
		// It also has no push mode: patterns arrive one period at a time.
		out.also(vanillaOnly(allowedHeightsFunc(allowed)), vanillaOnly(mustHeightsFunc(mustHeights)))
		for p := minPeriod; p <= maxPeriod && !out.stopped; p++ {
			for _, ss := range siteswap.GenerateMultiplexPatterns(
				uint(props), uint(p), maxHeight, uint(multiplex), startState,
			) {
				if !out.add(ss) {
					break
				}
			}
		}
	case usePrimeSearch:
		// Only prime patterns are wanted, and there are enough of them to find
		// that walking the state graph beats generating every pattern and
		// throwing the composite ones away.
		out.also(vanillaOnly(mustHeightsFunc(mustHeights)), vanillaOnly(passingInterfaceFunc(passing)))
		search = search.WithPatternFunc(func(v *siteswap.VanillaSiteswap) bool {
			// the search roots each pattern at the lowest numbered state of
			// its cycle; the generator reports the canonical rotation
			return out.add(v.Normalize().Dump())
		})
		if _, err := search.Run(); err != nil {
			return fmt.Errorf("failed to search for prime siteswaps: %w", err)
		}
	default:
		g := siteswap.NewGenerator(props, minPeriod, minHeight)
		g = g.WithPeriodRange(minPeriod, maxPeriod)
		g = g.WithHeights(allowed)
		g = g.WithMustHeights(mustHeights)
		if passing != nil {
			g = g.WithPassingInterface(passing)
		}
		// When only single-orbit patterns are wanted, generate them directly
		// instead of generating everything and discarding the rest. The
		// keep predicate then passes them through unchanged.
		if hasFilter(filters, criteriaSingleOrbit, FilterOnly) {
			g = g.WithSingleOrbit()
		}
		g = g.WithPatternFunc(func(v *siteswap.VanillaSiteswap) bool {
			return out.add(v.Dump())
		})
		if _, err := g.Generate(); err != nil {
			return fmt.Errorf("failed to generate siteswaps: %w", err)
		}
	}

	return nil
}

// How much of a streamed result is held back before it goes out: a batch is
// flushed once it has this many patterns, or once this long has passed since
// the last one, whichever comes first. The size keeps the per-batch overhead
// (a JSON encode and, in the browser, a postMessage) off the hot path; the
// interval keeps a search that finds patterns rarely from looking stalled.
const (
	streamBatchSize     = 200
	streamFlushInterval = 150 * time.Millisecond
)

// collector receives every generated pattern, drops the ones the filters
// reject, and either accumulates the rest or streams them out in batches. It
// is also what enforces the result limit: add reports false once generation
// should stop, which the producers pass back into their search.
type collector struct {
	keep      func(*siteswap.Siteswap) bool
	limit     int
	emit      func([]*siteswap.Siteswap) bool
	batch     []*siteswap.Siteswap
	all       []*siteswap.Siteswap
	lastFlush time.Time
	truncated bool
	stopped   bool
	canceled  bool
	// done is the caller's cancellation signal, nil when there is none.
	// Checked every cancelCheckEvery patterns rather than on each one: the
	// check is a channel receive, while a pattern can be as cheap as a few
	// hundred nanoseconds.
	done <-chan struct{}
	seen int
	// rank, when set, makes the limit apply after sorting: the collector
	// keeps the best `limit` patterns by these sorters rather than the first
	// `limit` it finds.
	rank []compare
	// sample, when set, keeps one uniformly random pattern of those that
	// pass keep (reservoir sampling) instead of all of them. It returns a
	// number in [0, n).
	sample func(n int) int
	// matched counts the patterns that passed keep while ranking or sampling.
	matched int
}

// maxRankedScan bounds how many matching patterns a ranked search looks at
// before it gives up on finding better ones, so that sorting the whole result
// space of a huge query stays affordable. Past it the result is the best of
// the first maxRankedScan matches, and truncated.
const maxRankedScan = 200_000

// rankBeforeLimit makes the collector return the best `limit` patterns under
// the sorters, instead of the first ones found. It only keeps a bounded
// buffer, at the price of searching on after the limit is reached.
func (c *collector) rankBeforeLimit(sorters []compare) {
	c.rank = sorters
}

// cancelCheckEvery is how many patterns pass between cancellation checks.
const cancelCheckEvery = 256

func newCollector(
	ctx context.Context, keep func(*siteswap.Siteswap) bool, limit int,
	emit func([]*siteswap.Siteswap) bool,
) *collector {
	c := &collector{
		keep:      keep,
		limit:     limit,
		emit:      emit,
		all:       make([]*siteswap.Siteswap, 0),
		lastFlush: time.Now(),
	}
	if ctx != nil {
		c.done = ctx.Done()
	}
	return c
}

// canceledNow reports whether the caller has given up on this search, so
// the producers can be told to stop. Without it a generation runs to
// completion even though nothing is left to receive it: the HTTP handlers
// discard the request context, so a client that disconnects (or a request
// that outlives its timeout) leaves the search burning CPU to the end.
func (c *collector) canceledNow() bool {
	if c.done == nil {
		return false
	}
	c.seen++
	if c.seen%cancelCheckEvery != 0 {
		return false
	}
	select {
	case <-c.done:
		return true
	default:
		return false
	}
}

// halted reports whether generation should end now, for a producer to ask
// between the patterns it discards itself, which never reach add.
func (c *collector) halted() bool {
	if !c.stopped && c.canceledNow() {
		c.canceled = true
		c.stopped = true
	}
	return c.stopped
}

// also narrows the collector with further per-pattern conditions, for the
// constraints a particular producer does not enforce itself.
func (c *collector) also(keep ...func(*siteswap.Siteswap) bool) {
	prev := c.keep
	c.keep = func(ss *siteswap.Siteswap) bool {
		if !prev(ss) {
			return false
		}
		for _, k := range keep {
			if !k(ss) {
				return false
			}
		}
		return true
	}
}

// add takes one generated pattern and reports whether generation should carry
// on. A rejected pattern is not a reason to stop, a full result is.
func (c *collector) add(ss *siteswap.Siteswap) bool {
	if c.stopped {
		return false
	}
	if c.canceledNow() {
		c.canceled = true
		c.stopped = true
		return false
	}
	if !c.keep(ss) {
		return true
	}
	if c.sample != nil {
		// The nth match replaces the pick with probability 1/n, which leaves
		// every match equally likely to be the one kept.
		c.matched++
		if c.sample(c.matched) == 0 {
			c.all = append(c.all[:0], ss)
		}
		return true
	}
	if c.emit != nil {
		// The pattern itself goes out with its batch; only what sorting
		// needs stays behind, or a long run holds every pattern's states
		// and orbits until the end (enough to exhaust the wasm heap).
		c.all = append(c.all, sortKeys(ss))
		c.batch = append(c.batch, ss)
		if len(c.batch) >= streamBatchSize || time.Since(c.lastFlush) >= streamFlushInterval {
			if !c.flush() {
				return false
			}
		}
	} else {
		c.all = append(c.all, ss)
	}
	if c.rank != nil {
		return c.addRanked()
	}
	if c.limit > 0 && len(c.all) >= c.limit {
		c.truncated = true
		c.stopped = true
		return false
	}
	return true
}

// addRanked is add's bookkeeping for a ranked search: it keeps the buffer
// within twice the limit by sorting and cutting it back, which is cheaper than
// sorting after every pattern, and stops after maxRankedScan matches.
func (c *collector) addRanked() bool {
	c.matched++
	if len(c.all) >= 2*c.limit {
		c.trimRanked()
	}
	if c.matched >= maxRankedScan {
		c.truncated = true
		c.stopped = true
		return false
	}
	return true
}

// trimRanked sorts the buffer and drops everything past the limit.
func (c *collector) trimRanked() {
	sort(c.all, c.rank...)
	if len(c.all) > c.limit {
		c.all = c.all[:c.limit]
		c.truncated = true
	}
}

// sortKeys is the part of a pattern the sorters (see sort.go) look at.
func sortKeys(ss *siteswap.Siteswap) *siteswap.Siteswap {
	return &siteswap.Siteswap{
		Notation:   ss.Notation,
		Props:      ss.Props,
		Period:     ss.Period,
		MaxHeight:  ss.MaxHeight,
		IsPrime:    ss.IsPrime,
		IsExcited:  ss.IsExcited,
		Difficulty: ss.Difficulty,
	}
}

// flush hands the pending batch to the consumer, and reports whether it wants
// more. It is a no-op when nothing is pending or nothing is streaming.
func (c *collector) flush() bool {
	if c.emit == nil || len(c.batch) == 0 {
		return !c.stopped
	}
	batch := c.batch
	c.batch = nil
	c.lastFlush = time.Now()
	if !c.emit(batch) {
		c.stopped = true
		return false
	}
	return true
}

// result sorts what was collected and packages it. A streaming collector
// reports the order the patterns should be shown in rather than the patterns,
// which already went out in the batches.
func (c *collector) result(sorters []compare) *GenerateResult {
	c.flush()
	if c.rank != nil {
		c.trimRanked()
	}
	sort(c.all, sorters...)
	res := &GenerateResult{Count: len(c.all), Truncated: c.truncated}
	if c.emit == nil {
		res.Siteswaps = c.all
		return res
	}
	res.Order = make([]string, len(c.all))
	for i, ss := range c.all {
		res.Order[i] = ss.Notation
	}
	return res
}

// Thresholds for preferring the prime graph search over the generator. The
// search pays a setup cost proportional to the size of the state graph and then
// only ever visits prime patterns, while the generator starts immediately but
// spends most of its time on composite patterns it will discard. So the search
// wins for long periods and loses on big graphs, where its setup dominates and
// almost every pattern is prime anyway.
//
// The crossover measured by BenchmarkPrimeSearch and BenchmarkPrimeGenerator
// sits near period 4 for the smallest graphs and rises with graph size: at
// 12870 states (8 props, max throw 16) the search only pulls ahead at period 7,
// and at 184756 states (10, 20) not by period 9. These limits stay inside the
// region where the search is at worst a match and usually several times faster.
const (
	primeSearchMinPeriod = 5
	primeSearchMaxStates = 5000
)

// primeSearchFor returns the prime pattern search to use for these parameters,
// and whether it is the better tool for the job than the generator.
func primeSearchFor(
	props int, maxHeight siteswap.Height, minPeriod, maxPeriod int,
	allowed []siteswap.Height, filters []FilterSpec,
) (siteswap.PrimeSearch, bool) {
	search := siteswap.NewPrimeSearch(props, maxHeight).
		WithPeriodRange(minPeriod, maxPeriod).
		WithHeights(allowed)

	if !hasFilter(filters, criteriaPrime, FilterOnly) {
		return search, false
	}
	if maxPeriod < primeSearchMinPeriod {
		return search, false
	}
	states := search.GraphStates()
	return search, states > 0 && states <= primeSearchMaxStates
}

// throwCounts tallies a pattern's throws by height, with empty beats counting
// as height 0. It reports false for a notation it cannot read as plain heights,
// which the height constraints then treat as failing.
func throwCounts(ss *siteswap.Siteswap) (map[siteswap.Height]int, bool) {
	counts := make(map[siteswap.Height]int)
	for _, r := range ss.Notation {
		if r == '[' || r == ']' {
			continue
		}
		h, err := siteswap.ParseHeight(string(r))
		if err != nil {
			return nil, false
		}
		counts[h]++
	}
	return counts, true
}

// allowedHeightsFunc reports whether every throw of a pattern lies in the
// allowed set. The multiplex generator only bounds the maximum height, so
// exclusions and minimums are checked per pattern instead.
func allowedHeightsFunc(allowed []siteswap.Height) func(*siteswap.Siteswap) bool {
	allowedSet := make(map[siteswap.Height]struct{}, len(allowed))
	for _, h := range allowed {
		allowedSet[h] = struct{}{}
	}
	return func(ss *siteswap.Siteswap) bool {
		counts, ok := throwCounts(ss)
		if !ok {
			return false
		}
		for h := range counts {
			if _, ok := allowedSet[h]; !ok {
				return false
			}
		}
		return true
	}
}

// withPassingInterface reads params' passing interface, if it has one, and
// sets the period it fixes: filled in when empty, and checked otherwise.
func withPassingInterface(params GenerateParams) (GenerateParams, siteswap.PassingInterface, error) {
	if params.PassingInterface == "" {
		return params, nil, nil
	}
	passing, err := siteswap.ParsePassingInterface(params.PassingInterface)
	if err != nil {
		return params, nil, fmt.Errorf("invalid passing interface: %w", err)
	}
	n := len(passing)
	if params.Period == "" {
		params.Period = strconv.Itoa(n)
		return params, passing, nil
	}
	low, high, err := ParsePeriodRange(params.Period)
	if err != nil {
		return params, nil, fmt.Errorf("invalid period range: %w", err)
	}
	if low != n || high != n {
		return params, nil, fmt.Errorf("a passing interface of %d beats needs period %d, not %s", n, n, params.Period)
	}
	return params, passing, nil
}

// passingInterfaceFunc reports whether a vanilla pattern, juggled four
// handed, has an interface passing matches; with no interface, every one
// does.
func passingInterfaceFunc(passing siteswap.PassingInterface) func(*siteswap.Siteswap) bool {
	return func(ss *siteswap.Siteswap) bool {
		if passing == nil {
			return true
		}
		v, err := siteswap.NewVanilla(ss.Notation)
		return err == nil && v.MatchesInterface(passing)
	}
}

// mustHeightsFunc reports whether a pattern's per-height throw counts cover the
// must-multiset (a height required k times must appear at least k times). An
// empty must-multiset accepts everything. Used by the producers that are not
// instrumented for the constraint - the multiplex generator and the prime
// search; the vanilla generator honors it during generation instead.
func mustHeightsFunc(must []siteswap.Height) func(*siteswap.Siteswap) bool {
	if len(must) == 0 {
		return func(*siteswap.Siteswap) bool { return true }
	}
	need := make(map[siteswap.Height]int, len(must))
	for _, m := range must {
		need[m]++
	}
	return func(ss *siteswap.Siteswap) bool {
		counts, ok := throwCounts(ss)
		if !ok {
			return false
		}
		for m, c := range need {
			if counts[m] < c {
				return false
			}
		}
		return true
	}
}

// mustInfeasibilityReason returns a human-readable explanation when the
// must-multiset cannot be satisfied for any requested period, or "" otherwise.
// The three necessary conditions loosen monotonically with period, so it is
// enough to evaluate them at the largest requested period (maxPeriod). A
// pattern of period p has at most p*multiplex throws summing to props*p.
func mustInfeasibilityReason(
	props, maxPeriod, multiplex int, allowed, must []siteswap.Height,
) string {
	if len(must) == 0 {
		return ""
	}
	allowedSet := make(map[siteswap.Height]bool, len(allowed))
	for _, h := range allowed {
		allowedSet[h] = true
	}
	for _, h := range must {
		if !allowedSet[h] {
			return fmt.Sprintf("must-include height %d is excluded or outside the height range", h)
		}
	}
	if maxThrows := maxPeriod * multiplex; len(must) > maxThrows {
		return fmt.Sprintf("must-include needs %d throws but period %d allows at most %d", len(must), maxPeriod, maxThrows)
	}
	sum := 0
	for _, h := range must {
		sum += int(h)
	}
	if budget := props * maxPeriod; sum > budget {
		return fmt.Sprintf(
			"must-include heights sum to %d but %d props over period %d sum to %d",
			sum, props, maxPeriod, budget,
		)
	}
	return ""
}

// GetSiteswapInfo analyzes a siteswap pattern and returns detailed information about it
func (s *SiteswapService) GetSiteswapInfo(pattern string) *siteswap.Siteswap {
	ss, err := siteswap.New(pattern)
	if err != nil {
		return &siteswap.Siteswap{
			Notation: pattern,
			Valid:    false,
			Error:    err.Error(),
		}
	}
	// a pattern with no slide has none: Slide says why, which isn't wanted here
	slides, _ := siteswap.Slide(pattern)
	for _, slide := range slides {
		ss.Slides = append(ss.Slides, slide.Notation)
	}
	// nor does one whose direct starts are not worked out
	ss.DirectStarts, _ = siteswap.DirectStarts(pattern)
	// likewise a sync pattern that is no sprung one has no async original
	if ss.Flags.Sync {
		if async, err := siteswap.Desprung(pattern, siteswap.DefaultSprungFiller); err == nil {
			ss.Unsprung = async.Notation
		}
	}
	return ss
}

// allowedHeights creates a list of allowed heights excluding the specified ones
func (s *SiteswapService) allowedHeights(
	minHeight, maxHeight siteswap.Height, exclude []siteswap.Height,
) []siteswap.Height {
	heights := make([]siteswap.Height, 0, maxHeight-minHeight+1)
	for h := minHeight; h <= maxHeight; h++ {
		if !slices.Contains(exclude, h) {
			heights = append(heights, h)
		}
	}
	return heights
}

// MakeSyncGraph generates the state graph of solo sync patterns, as DOT.
func (s *SiteswapService) MakeSyncGraph(props, height string) (string, error) {
	p, err := parseNonNegative(props)
	if err != nil {
		return "", err
	}
	h, err := parseHeight(height)
	if err != nil {
		return "", fmt.Errorf("invalid height: %w", err)
	}
	return siteswap.NewSyncGraph(p, h).Digraph(), nil
}
