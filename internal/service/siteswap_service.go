// Package service provides business logic for siteswap operations.
// This layer abstracts the core functionality and can be used by both CLI and API.
package service

import (
	"fmt"
	"math"
	"slices"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// DiagramParams represents parameters for generating a siteswap diagram
type DiagramParams struct {
	Props  int `json:"props"`
	Height int `json:"height"`
}

// GenerateParams represents parameters for generating siteswap patterns
type GenerateParams struct {
	Props          int               `json:"props"`
	MinPeriod      int               `json:"min_period"`
	MaxPeriod      int               `json:"max_period"`
	MinHeight      siteswap.Height   `json:"min_height"`
	MaxHeight      siteswap.Height   `json:"max_height"`
	ExcludeHeights []siteswap.Height `json:"exclude_heights"`
	Filters        []FilterSpec      `json:"filters"`
}

// FilterSpec represents a filter specification with criteria name and type
type FilterSpec struct {
	Criteria string `json:"criteria"`
	Type     string `json:"type"`
}

// DiagramResult represents the result of generating a diagram
type DiagramResult struct {
	Diagram string `json:"diagram"`
	Props   int    `json:"props"`
	Height  int    `json:"height"`
}

// GenerateResult represents the result of generating siteswap patterns
type GenerateResult struct {
	Siteswaps []string `json:"siteswaps"`
	Count     int      `json:"count"`
	Props     int      `json:"props"`
	MinPeriod int      `json:"min_period"`
	MaxPeriod int      `json:"max_period"`
	MinHeight int      `json:"min_height"`
	MaxHeight int      `json:"max_height"`
}

// InfoResult represents detailed information about a siteswap
type InfoResult struct {
	Pattern   string   `json:"pattern"`
	Valid     bool     `json:"valid"`
	Error     string   `json:"error,omitempty"`
	Props     int      `json:"props,omitempty"`
	Jugglers  int      `json:"jugglers,omitempty"`
	Period    int      `json:"period,omitempty"`
	MaxHeight int      `json:"max_height,omitempty"`
	IsPrime   bool     `json:"is_prime,omitempty"`
	IsExcited bool     `json:"is_excited,omitempty"`
	States    []string `json:"states,omitempty"`
}

// SiteswapService provides business logic for siteswap operations
type SiteswapService struct{}

// NewSiteswapService creates a new SiteswapService
func NewSiteswapService() *SiteswapService {
	return &SiteswapService{}
}

// GenerateDiagram generates a siteswap state diagram
func (s *SiteswapService) GenerateDiagram(params DiagramParams) (*DiagramResult, error) {
	// Validate parameters
	if params.Props <= 0 {
		return nil, fmt.Errorf("props must be positive, got %d", params.Props)
	}
	if params.Height <= 0 {
		return nil, fmt.Errorf("height must be positive, got %d", params.Height)
	}

	// Generate the diagram
	diagram, err := siteswap.Diagram(params.Props, params.Height)
	if err != nil {
		return nil, fmt.Errorf("failed to generate diagram: %w", err)
	}

	return &DiagramResult{
		Diagram: diagram,
		Props:   params.Props,
		Height:  params.Height,
	}, nil
}

// GeneratePatterns generates siteswap patterns based on the given parameters
func (s *SiteswapService) GeneratePatterns(params GenerateParams) (*GenerateResult, error) {
	// Validate parameters
	if params.Props <= 0 {
		return nil, fmt.Errorf("props must be positive, got %d", params.Props)
	}
	if params.MinPeriod <= 0 {
		return nil, fmt.Errorf("min_period must be positive, got %d", params.MinPeriod)
	}
	if params.MaxPeriod <= 0 {
		return nil, fmt.Errorf("max_period must be positive, got %d", params.MaxPeriod)
	}
	if params.MinPeriod > params.MaxPeriod {
		return nil, fmt.Errorf("min_period (%d) cannot be greater than max_period (%d)", params.MinPeriod, params.MaxPeriod)
	}
	if params.MinHeight > params.MaxHeight {
		return nil, fmt.Errorf("min_height (%d) cannot be greater than max_height (%d)", params.MinHeight, params.MaxHeight)
	}

	// Generate siteswaps
	g := siteswap.NewGenerator(params.Props, params.MinPeriod, params.MinHeight)
	g = g.WithPeriodRange(params.MinPeriod, params.MaxPeriod)

	// Create allowed heights list
	allowed := s.allowedHeights(params.MinHeight, params.MaxHeight, params.ExcludeHeights)
	g = g.WithHeights(allowed)

	siteswaps, err := g.Generate()
	if err != nil {
		return nil, fmt.Errorf("failed to generate siteswaps: %w", err)
	}

	// Apply filters
	for _, filterSpec := range params.Filters {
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
	result := make([]string, len(siteswaps))
	for i, ss := range siteswaps {
		result[i] = ss.String()
	}

	maxHeight := params.MaxHeight
	maxHeightInt := int(maxHeight)
	if maxHeight == math.MaxInt {
		maxHeightInt = -1 // Use -1 to indicate infinity in JSON
	}

	return &GenerateResult{
		Siteswaps: result,
		Count:     len(result),
		Props:     params.Props,
		MinPeriod: params.MinPeriod,
		MaxPeriod: params.MaxPeriod,
		MinHeight: int(params.MinHeight),
		MaxHeight: maxHeightInt,
	}, nil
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
