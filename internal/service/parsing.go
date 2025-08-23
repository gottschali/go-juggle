package service

import (
	"fmt"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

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

// FilterSpec represents a filter specification with criteria name and type
type FilterSpec struct {
	Criteria string `json:"criteria"`
	Type     string `json:"type"`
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

	var low, high int
	var errLow, errHigh error

	parts := strings.SplitN(rangeStr, "-", 2)
	switch len(parts) {
	case 1:
		low, errLow = parseNonNegative(parts[0])
		high, errHigh = low, errLow
	case 2:
		lowStr, highStr := strings.TrimSpace(parts[0]), strings.TrimSpace(parts[1])
		if lowStr != "" {
			low, errLow = parseNonNegative(lowStr)
		}
		if highStr != "" {
			high, errHigh = parseNonNegative(highStr)
		}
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
		height, err := parseNonNegative(part)
		if err != nil {
			return nil, err
		}
		heights = append(heights, siteswap.Height(height))
	}
	return heights, nil
}

// ParseEntryExit parses a notation with optional entry and exit parts
// Format: "(entry)siteswap(exit)"
// This is syntactic only, the siteswap is not validated
// TODO: should handle optional entry/exit parts more gracefully
func ParseEntryExit(notation string) (entry, siteswap, exit string, err error) {
	notation = strings.TrimSpace(notation)
	matches := regexp.MustCompile(`^\(([^)]+)\)?(.*?)\(([^)]+)\)?$`).FindStringSubmatch(notation)
	if matches == nil {
		err = fmt.Errorf("invalid notation format: %s", notation)
		return
	}
	entry = matches[1]
	siteswap = matches[2]
	if len(matches) >= 3 {
		exit = matches[3]
	}
	return
}

func parseNonNegative(s string) (int, error) {
	s = strings.TrimSpace(s)
	h, err := siteswap.ParseHeight(s)
	if err == nil {
		return int(h), nil
	}
	props, err := strconv.Atoi(s)
	if err != nil || props < 0 {
		return 0, fmt.Errorf("invalid non-negative value: %s", s)
	}
	return props, nil
}
