// Package service provides business logic for siteswap operations.
// This layer abstracts the core functionality and can be used by both CLI and API.
package service

import (
	"context"
	"fmt"
	"os/exec"
	"slices"
	"strconv"
	"strings"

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
// nolint: lll
type GenerateResult struct {
	Count          int                  `json:"count" example:"10" doc:"Number of generated siteswaps"`
	Siteswaps      []*siteswap.Siteswap `json:"siteswaps" doc:"List of generated siteswaps with entries"`
	ExcludeHeights string               `json:"exclude_heights" example:"1,2" doc:"Comma-separated list of heights to exclude"`
	Reason         string               `json:"reason,omitempty" example:"must-include heights sum to 9 but 3 props over period 2 sum to 6" doc:"Why no siteswaps were generated, when provably infeasible"`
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
	height, err := strconv.Atoi(params.Height)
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

// MakeGraphSVG generates a siteswap state diagram as SVG
func (s *SiteswapService) MakeGraphSVG(
	ctx context.Context, pattern, props, height, multiplex string, compress bool,
) (string, error) {
	var dotString string
	var err error
	if pattern != "" {
		dotString, err = s.MakeGraphForPattern(pattern, compress)
		if err != nil {
			return "", err
		}
	} else {
		if _, _, err := ParseBoundedRange(height, 0, 20); err != nil {
			return "", fmt.Errorf("invalid height: %w", err)
		}
		if _, err := parseStrictIntInRange(props, 1, 20); err != nil {
			return "", fmt.Errorf("invalid props: %w", err)
		}
		if _, err := parseStrictIntInRange(multiplex, 1, 10); err != nil {
			return "", fmt.Errorf("invalid multiplex: %w", err)
		}
		dotString, err = s.MakeGraph(props, height, multiplex)
		if err != nil {
			return "", err
		}
	}
	cmd := exec.CommandContext(ctx, "dot", "-Tsvg")
	cmd.Stdin = strings.NewReader(dotString)

	output, err := cmd.Output()
	if err != nil {
		return "", fmt.Errorf("failed to convert DOT to SVG: %w", err)
	}

	return string(output), nil
}

// GeneratePatternsBounded rejects open-ended or oversized ranges before
// delegating to the generator. It is used by the HTTP API, while the CLI can
// keep using GeneratePatterns for its more permissive range syntax.
func (s *SiteswapService) GeneratePatternsBounded(params GenerateParams) (*GenerateResult, error) {
	if _, err := parseStrictIntInRange(params.Props, 1, 20); err != nil {
		return nil, fmt.Errorf("invalid props: %w", err)
	}
	if _, _, err := ParseBoundedRange(params.Height, 0, 20); err != nil {
		return nil, fmt.Errorf("invalid height range: %w", err)
	}
	if _, _, err := ParseBoundedRange(params.Period, 1, 20); err != nil {
		return nil, fmt.Errorf("invalid period range: %w", err)
	}
	return s.GeneratePatterns(params)
}

// MakeGraphJSON generates a structured siteswap state graph (nodes + edges)
// for the given props/height/multiplex parameters.
func (s *SiteswapService) MakeGraphJSON(props, height, multiplex string) (*siteswap.GraphJSON, error) {
	p, err := parseNonNegative(props)
	if err != nil {
		return nil, err
	}
	h, err := parseNonNegative(height)
	if err != nil {
		return nil, fmt.Errorf("invalid height: %w", err)
	}
	m, err := parseNonNegative(multiplex)
	if err != nil {
		return nil, fmt.Errorf("invalid multiplex: %w", err)
	}
	graph := siteswap.NewFullGraph(p, siteswap.Height(h), m)
	result := graph.JSON()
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
	h, err := parseNonNegative(height)
	if err != nil {
		return "", fmt.Errorf("invalid height: %w", err)
	}
	m, err := parseNonNegative(multiplex)
	if err != nil {
		return "", fmt.Errorf("invalid multiplex: %w", err)
	}
	diagram := siteswap.NewFullGraph(p, siteswap.Height(h), m)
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

// GenerateParams represents parameters for generating siteswap patterns
type GenerateParams struct {
	Props          string `json:"props"`
	Period         string `json:"period"`
	Height         string `json:"height"`
	Multiplex      string `json:"multiplex"`
	StartState     string `json:"start_state"`
	ExcludeHeights string `json:"exclude_heights"`
	MustHeights    string `json:"must_heights"`
	Filters        string `json:"filters"`
	DisableEntries bool   `json:"disable_entries"`
	Sorters        string `json:"sorters"`
}

// GeneratePatterns generates siteswap patterns based on the given parameters
func (s *SiteswapService) GeneratePatterns(params GenerateParams) (*GenerateResult, error) {
	filters, err := ParseFilter(params.Filters)
	if err != nil {
		return nil, fmt.Errorf("invalid filters: %w", err)
	}
	sorters, err := parseSortSpec(params.Sorters)
	if err != nil {
		return nil, fmt.Errorf("invalid sorting spec: %w", err)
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

	// Detect provably-unsatisfiable must combinations early and return an empty
	// result carrying the reason, instead of searching and finding nothing.
	if reason := mustInfeasibilityReason(props, maxPeriod, multiplex, allowed, mustHeights); reason != "" {
		return &GenerateResult{Siteswaps: []*siteswap.Siteswap{}, Count: 0, Reason: reason}, nil
	}

	siteswaps := make([]*siteswap.Siteswap, 0)
	if multiplex > 1 {
		// Multiplex generation honors only the max height; restrict the
		// remaining height constraints afterwards.
		for p := minPeriod; p <= maxPeriod; p++ {
			gp := siteswap.GenerateMultiplexPatterns(uint(props), uint(p), maxHeight, uint(multiplex), startState)
			siteswaps = append(siteswaps, gp...)
		}
		siteswaps = filterAllowedHeights(siteswaps, allowed)
		siteswaps = filterMustHeights(siteswaps, mustHeights)
	} else {
		g := siteswap.NewGenerator(props, minPeriod, minHeight)
		g = g.WithPeriodRange(minPeriod, maxPeriod)
		g = g.WithHeights(allowed)
		g = g.WithMustHeights(mustHeights)
		// When only single-orbit patterns are wanted, generate them directly
		// instead of generating everything and discarding the rest. The
		// post-filter below then passes them through unchanged.
		if hasFilter(filters, criteriaSingleOrbit, FilterOnly) {
			g = g.WithSingleOrbit()
		}
		vs, err := g.Generate()
		if err != nil {
			return nil, fmt.Errorf("failed to generate siteswaps: %w", err)
		}
		for _, v := range vs {
			siteswaps = append(siteswaps, v.Dump())
		}
	}

	// Apply filters
	for _, filterSpec := range filters {
		criteria, err := s.createFilterCriteria(filterSpec.Criteria)
		if err != nil {
			return nil, fmt.Errorf("invalid filter criteria: %w", err)
		}

		filterType, err := s.parseFilterType(filterSpec.Type)
		if err != nil {
			return nil, fmt.Errorf("invalid filter type: %w", err)
		}

		siteswaps = s.applyFilter(siteswaps, criteria, filterType)
	}

	// Sort the result
	// always add a tiebreaker
	sorters = append(sorters, sortByNotation)
	sort(siteswaps, sorters...)

	return &GenerateResult{
		Siteswaps: siteswaps,
		Count:     len(siteswaps),
	}, nil
}

// filterAllowedHeights keeps only patterns whose throws (with empty beats
// counting as height 0) all lie in the allowed set. The generator only
// bounds the maximum height, so exclusions and minimums are applied here.
func filterAllowedHeights(siteswaps []*siteswap.Siteswap, allowed []siteswap.Height) []*siteswap.Siteswap {
	allowedSet := make(map[siteswap.Height]struct{}, len(allowed))
	for _, h := range allowed {
		allowedSet[h] = struct{}{}
	}
	res := make([]*siteswap.Siteswap, 0, len(siteswaps))
outer:
	for _, ss := range siteswaps {
		for _, r := range ss.Notation {
			if r == '[' || r == ']' {
				continue
			}
			h, err := siteswap.ParseHeight(string(r))
			if err != nil {
				continue outer
			}
			if _, ok := allowedSet[h]; !ok {
				continue outer
			}
		}
		res = append(res, ss)
	}
	return res
}

// filterMustHeights keeps only patterns whose per-height throw counts cover the
// must-multiset (a height required k times must appear at least k times). Empty
// must leaves the input unchanged. Used for the multiplex path, whose matrix
// generation is not instrumented for the constraint; the vanilla generator
// honors it during generation instead.
func filterMustHeights(siteswaps []*siteswap.Siteswap, must []siteswap.Height) []*siteswap.Siteswap {
	if len(must) == 0 {
		return siteswaps
	}
	need := make(map[siteswap.Height]int, len(must))
	for _, m := range must {
		need[m]++
	}
	res := make([]*siteswap.Siteswap, 0, len(siteswaps))
	for _, ss := range siteswaps {
		counts := make(map[siteswap.Height]int)
		ok := true
		for _, r := range ss.Notation {
			if r == '[' || r == ']' {
				continue
			}
			h, err := siteswap.ParseHeight(string(r))
			if err != nil {
				ok = false
				break
			}
			counts[h]++
		}
		if !ok {
			continue
		}
		hasAll := true
		for m, c := range need {
			if counts[m] < c {
				hasAll = false
				break
			}
		}
		if hasAll {
			res = append(res, ss)
		}
	}
	return res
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
	// Try to parse the siteswap using siteswap.New()
	ss, err := siteswap.New(pattern)
	if err != nil {
		return &siteswap.Siteswap{
			Notation: pattern,
			Valid:    false,
			Error:    err.Error(),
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
