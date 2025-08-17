// Package service provides business logic for siteswap operations.
// This layer abstracts the core functionality and can be used by both CLI and API.
package service

import (
	"fmt"
	"math"
	"slices"
	"strconv"
	"strings"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// DiagramParams represents parameters for generating a siteswap diagram
type DiagramParams struct {
	Props  string `json:"props"`
	Height string `json:"height"`
}

// FilterSpec represents a filter specification with criteria name and type
type FilterSpec struct {
	Criteria string `json:"criteria"`
	Type     string `json:"type"`
}

// DiagramResult represents the result of generating a diagram
type DiagramResult struct {
	Diagram string `json:"diagram" doc:"a siteswap transition diagram in string representation"`
	Props   int    `json:"props" example:"3" doc:"Number of props"`
	Height  int    `json:"height" example:"5" doc:"Maximum throw height"`
}

// not really needed, could remove and just call the functions directly?

// SiteswapService provides business logic for siteswap operations
type SiteswapService struct{}

// NewSiteswapService creates a new SiteswapService
func NewSiteswapService() *SiteswapService {
	return &SiteswapService{}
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

// GenerateParams represents parameters for generating siteswap patterns
type GenerateParams struct {
	Props          string `json:"props"`
	Period         string `json:"period"`
	Height         string `json:"height"`
	ExcludeHeights string `json:"exclude_heights"`
	Filters        string `json:"filters"`
	DisableEntries bool   `json:"disable_entries"`
}

// SiteswapEntry represents a single siteswap entry in the result
type SiteswapEntry struct {
	Siteswap string `json:"siteswap" example:"3" doc:"Siteswap pattern in string representation"`
	Entry    string `json:"entry,omitempty" example:"5" doc:"Entry for an excited siteswap, e.g., 5 for 561"`
	Exit     string `json:"exit,omitempty" example:"3" doc:"Exit for an excited siteswap, e.g., 3 for 561"`
}

// GenerateResult represents the result of generating siteswap patterns
// nolint: lll
type GenerateResult struct {
	Count          int             `json:"count" example:"10" doc:"Number of generated siteswaps"`
	Siteswaps      []SiteswapEntry `json:"siteswaps" example:"[{\"siteswap\":\"3\",\"entry\":\"5\"}]" doc:"List of generated siteswaps with entries"`
	Props          int             `json:"props" example:"3" doc:"Number of props"`
	MinPeriod      int             `json:"min_period" example:"1" doc:"Minimum period"`
	MaxPeriod      int             `json:"max_period" example:"3" doc:"Maximum period"`
	MinHeight      int             `json:"min_height" example:"0" doc:"Minimum height"`
	MaxHeight      int             `json:"max_height" example:"5" doc:"Maximum height"`
	ExcludeHeights string          `json:"exclude_heights" example:"1,2" doc:"Comma-separated list of heights to exclude"`
	PrimeFilter    FilterSpec      `json:"prime_filter"  doc:"Prime filter setting"`
	ExcitedFilter  FilterSpec      `json:"excited_filter" doc:"Excited filter setting"`
}

// GeneratePatterns generates siteswap patterns based on the given parameters
func (s *SiteswapService) GeneratePatterns(params GenerateParams) (*GenerateResult, error) {
	filters, err := ParseFilter(params.Filters)
	if err != nil {
		return nil, fmt.Errorf("invalid filters: %w", err)
	}

	props, err := strconv.Atoi(params.Props)
	if err != nil {
		return nil, fmt.Errorf("invalid props: %s", params.Props)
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

	// Validate parameters
	if props <= 0 {
		return nil, fmt.Errorf("props must be positive, got %d", props)
	}
	if minPeriod <= 0 {
		return nil, fmt.Errorf("min_period must be positive, got %d", minPeriod)
	}
	if maxPeriod <= 0 {
		return nil, fmt.Errorf("max_period must be positive, got %d", maxPeriod)
	}

	// Generate siteswaps
	g := siteswap.NewGenerator(props, minPeriod, minHeight)
	g = g.WithPeriodRange(minPeriod, maxPeriod)

	// Create allowed heights list
	allowed := s.allowedHeights(minHeight, maxHeight, excludeHeights)
	g = g.WithHeights(allowed)

	siteswaps, err := g.Generate()
	if err != nil {
		return nil, fmt.Errorf("failed to generate siteswaps: %w", err)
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

	// Convert to strings
	result := make([]SiteswapEntry, len(siteswaps))
	for i, ss := range siteswaps {
		result[i] = SiteswapEntry{
			Siteswap: ss.String(),
		}
		if !params.DisableEntries && ss.Excited() {
			result[i].Entry = siteswap.JoinStringer(ss.Entry(), "")
			result[i].Exit = siteswap.JoinStringer(ss.Exit(), "")
		}
	}

	return &GenerateResult{
		Siteswaps: result,
		Count:     len(result),
		Props:     props,
		MinPeriod: minPeriod,
		MaxPeriod: maxPeriod,
		MinHeight: int(minHeight),
		MaxHeight: int(maxHeight),
	}, nil
}

// InfoResult represents detailed information about a siteswap
// nolint: lll
type InfoResult struct {
	Pattern     string             `json:"pattern" example:"3" doc:"Siteswap pattern"`
	Valid       bool               `json:"valid" example:"true" doc:"Is the pattern valid"`
	Error       string             `json:"error,omitempty" example:"" doc:"Error message if invalid"`
	Props       int                `json:"props,omitempty" example:"3" doc:"Number of props"`
	Jugglers    int                `json:"jugglers,omitempty" example:"1" doc:"Number of jugglers"`
	Period      int                `json:"period,omitempty" example:"3" doc:"Period of the pattern"`
	MaxHeight   int                `json:"max_height,omitempty" example:"5" doc:"Maximum height of throws"`
	IsPrime     bool               `json:"is_prime,omitempty" example:"false" doc:"Is the pattern prime"`
	IsExcited   bool               `json:"is_excited,omitempty" example:"true" doc:"Is the pattern excited"`
	States      []string           `json:"states,omitempty" example:"[\"000\",\"100\"]" doc:"List of states in the pattern"`
	Normalized  string             `json:"normalized,omitempty" example:"441" doc:"Normalized siteswap pattern, if the original it not, e.g., 144"`
	Entry       string             `json:"entry,omitempty" example:"5" doc:"Entry for an excited siteswap, e.g., 4 for 51"`
	Exit        string             `json:"exit,omitempty" example:"5" doc:"Exit for an excited siteswap, e.g., 4 for 51"`
	Composition []string           `json:"composition,omitempty" doc:"Composition of the siteswap, if not prime"`
	Orbits      [][]siteswap.Throw `json:"orbits,omitempty" doc:"Orbits of the siteswap, if applicable"`
	FullOrbits  []string           `json:"full_orbits,omitempty" doc:"Full orbits of the siteswap, if applicable"`
}

// GetSiteswapInfo analyzes a siteswap pattern and returns detailed information about it
func (s *SiteswapService) GetSiteswapInfo(pattern string) *InfoResult {
	result := &InfoResult{
		Pattern: pattern,
		Valid:   false,
	}

	// Try to parse the siteswap using siteswap.New()
	ss, err := siteswap.New(pattern)
	if err != nil {
		result.Error = err.Error()
		return result
	}

	// Pattern is valid
	result.Valid = true

	// Basic properties
	result.Props = ss.Props()
	result.Jugglers = ss.Jugglers()
	result.Period = ss.Period()
	result.MaxHeight = int(ss.Height())

	// Pattern properties
	result.IsPrime = ss.Prime()
	result.IsExcited = ss.Excited()

	// State information
	stateStrings := make([]string, 0)
	for state := range ss.States() {
		stateStrings = append(stateStrings, state.String())
	}
	result.States = stateStrings

	normalized := siteswap.Normalize(ss)
	if normalized != ss {
		result.Normalized = normalized.String()
	}

	entry := siteswap.Entry(ss)
	if entry != nil {
		result.Entry = siteswap.JoinStringer(entry, "")
	}
	exit := siteswap.Exit(ss)
	if exit != nil {
		result.Exit = siteswap.JoinStringer(exit, "")
	}

	for _, comp := range siteswap.Composition(ss) {
		result.Composition = append(result.Composition, comp.String())
	}

	orbits, siteswapOrbits := siteswap.Orbits(ss)
	result.Orbits = orbits
	for _, s := range siteswapOrbits {
		result.FullOrbits = append(result.FullOrbits, s.String())
	}

	return result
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

// FilterCriteria interface for filtering siteswaps
type FilterCriteria interface {
	Test(s *siteswap.VanillaSiteswap) bool
	Name() string
}

// FilterType represents the type of filtering to apply
type FilterType string

const (
	// FilterInclude includes siteswaps that match the criteria
	FilterInclude FilterType = "include"
	// FilterExclude excludes siteswaps that match the criteria
	FilterExclude FilterType = "exclude"
	// FilterOnly only includes siteswaps that match the criteria
	FilterOnly FilterType = "only"
)

// primeCriteria filters based on prime property
type primeCriteria struct{}

func (pc primeCriteria) Test(s *siteswap.VanillaSiteswap) bool {
	return s.Prime()
}

func (pc primeCriteria) Name() string {
	return "prime"
}

// excitedCriteria filters based on excited property
type excitedCriteria struct{}

func (ec excitedCriteria) Test(s *siteswap.VanillaSiteswap) bool {
	return s.Excited()
}

func (ec excitedCriteria) Name() string {
	return "excited"
}

// createFilterCriteria creates a filter criteria from a string name
func (s *SiteswapService) createFilterCriteria(name string) (FilterCriteria, error) {
	switch name {
	case "prime":
		return primeCriteria{}, nil
	case "excited":
		return excitedCriteria{}, nil
	default:
		return nil, fmt.Errorf("unknown filter criteria: %s (valid: prime, excited)", name)
	}
}

// parseFilterType converts a string to FilterType
func (s *SiteswapService) parseFilterType(typeStr string) (FilterType, error) {
	switch typeStr {
	case "include":
		return FilterInclude, nil
	case "exclude":
		return FilterExclude, nil
	case "only":
		return FilterOnly, nil
	default:
		return "", fmt.Errorf("invalid filter type: %s (valid: include, exclude, only)", typeStr)
	}
}

// applyFilter applies a filter to a list of siteswaps
func (s *SiteswapService) applyFilter(
	siteswaps []*siteswap.VanillaSiteswap, criteria FilterCriteria, ft FilterType,
) []*siteswap.VanillaSiteswap {
	var filtered []*siteswap.VanillaSiteswap
	for _, ss := range siteswaps {
		matches := criteria.Test(ss)
		switch ft {
		case FilterInclude:
			// Include all patterns
		case FilterExclude:
			if matches {
				continue
			}
		case FilterOnly:
			if !matches {
				continue
			}
		}
		filtered = append(filtered, ss)
	}
	return filtered
}

// ParseFilter parses filter specifications in the format "criteria1=type1,criteria2=type2"
func ParseFilter(filterStr string) ([]FilterSpec, error) {
	if filterStr == "" {
		return nil, nil
	}

	var specs []FilterSpec
	pairs := strings.Split(filterStr, ",")

	for _, pair := range pairs {
		parts := strings.Split(strings.TrimSpace(pair), "=")
		if len(parts) != 2 {
			return nil, fmt.Errorf("invalid filter format: %s (expected format: criteria=type)", pair)
		}

		criteriaName := strings.TrimSpace(parts[0])
		filterTypeStr := strings.TrimSpace(parts[1])

		// Validate criteria name
		if !slices.Contains([]string{"prime", "excited"}, criteriaName) {
			return nil, fmt.Errorf("unknown filter criteria: %s (valid: prime, excited)", criteriaName)
		}

		// Validate filter type
		if !slices.Contains([]string{"include", "exclude", "only"}, filterTypeStr) {
			return nil, fmt.Errorf("invalid filter type: %s (valid: include, exclude, only)", filterTypeStr)
		}

		specs = append(specs, FilterSpec{
			Criteria: criteriaName,
			Type:     filterTypeStr,
		})
	}

	return specs, nil
}

// ParseRange parses specifications in formats "5", "3-5", "-5" (0-5), or "5-" (5-MaxInt)
func ParseRange(rangeStr string) (int, int, error) {
	if rangeStr == "" {
		return 0, 0, fmt.Errorf("empty specification")
	}

	parseValue := func(s string) (int, error) {
		if s == "" {
			return 0, nil
		}
		if v, err := strconv.Atoi(s); err == nil {
			return v, nil
		}
		h, err := siteswap.ParseHeight(strings.TrimSpace(s))
		if err != nil {
			return 0, fmt.Errorf("invalid height value: %w", err)
		}
		return int(h), nil
	}

	var low, high int
	var errLow, errHigh error

	parts := strings.SplitN(rangeStr, "-", 2)
	switch len(parts) {
	case 1:
		low, errLow = parseValue(parts[0])
		high, errHigh = low, errLow
	case 2:
		lowStr, highStr := strings.TrimSpace(parts[0]), strings.TrimSpace(parts[1])
		low, errLow = parseValue(lowStr)
		high, errHigh = parseValue(highStr)
		if lowStr == "" && errHigh == nil {
			// "-X" format
			low = 0
		} else if highStr == "" && errLow == nil {
			// "X-" format
			high = math.MaxInt
		}
	default:
		return 0, 0, fmt.Errorf("invalid range format: %s", rangeStr)
	}

	if errLow != nil {
		return 0, 0, fmt.Errorf("invalid minimum value: %w", errLow)
	}
	if errHigh != nil {
		return 0, 0, fmt.Errorf("invalid maximum value: %w", errHigh)
	}
	if low < 0 || high < 0 {
		return 0, 0, fmt.Errorf("values must be non-negative")
	}
	if low > high {
		return 0, 0, fmt.Errorf("minimum value (%d) cannot be greater than maximum value (%d)", low, high)
	}
	return low, high, nil
}

// parseHeightRange parses height specifications
func parseHeightRange(rangeStr string) (siteswap.Height, siteswap.Height, error) {
	low, high, err := ParseRange(rangeStr)
	if err != nil {
		return 0, 0, err
	}
	return siteswap.Height(low), siteswap.Height(high), nil
}

// ParsePeriodRange parses period specifications with validation that periods must be positive
func ParsePeriodRange(rangeStr string) (int, int, error) {
	low, high, err := ParseRange(rangeStr)
	if err != nil {
		return 0, 0, err
	}

	// For periods, only adjust min if it's from "-X" format (implicit 0)
	if strings.HasPrefix(rangeStr, "-") && low == 0 {
		low = 1
	}

	// Periods must be positive (not zero)
	if low <= 0 || high <= 0 {
		return 0, 0, fmt.Errorf("periods must be positive")
	}

	return low, high, nil
}

// ParseHeightList parses a comma-separated list of heights
func ParseHeightList(listStr string) ([]siteswap.Height, error) {
	if listStr == "" {
		return []siteswap.Height{}, nil
	}
	parts := strings.Split(listStr, ",")
	heights := make([]siteswap.Height, 0, len(parts))
	for _, part := range parts {
		height, err := siteswap.ParseHeight(strings.TrimSpace(part))
		if err != nil {
			return nil, fmt.Errorf("invalid height in list: %w", err)
		}
		heights = append(heights, height)
	}
	return heights, nil
}
