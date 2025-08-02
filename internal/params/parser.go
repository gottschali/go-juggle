// Package params provides utilities for parsing URL query parameters
// for siteswap operations, converting them to service parameters.
package params

import (
	"fmt"
	"math"
	"net/url"
	"slices"
	"strconv"
	"strings"

	"github.com/gottschali/go-juggle/internal/service"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// ParseDiagramParams parses URL query parameters for diagram generation
func ParseDiagramParams(values url.Values) (service.DiagramParams, error) {
	params := service.DiagramParams{
		Props:  3, // default
		Height: 0, // will be calculated if not provided
	}

	// Parse props
	if propsStr := values.Get("props"); propsStr != "" {
		props, err := strconv.Atoi(propsStr)
		if err != nil {
			return params, fmt.Errorf("invalid props parameter: %w", err)
		}
		if props <= 0 {
			return params, fmt.Errorf("props must be positive, got %d", props)
		}
		params.Props = props
	}

	// Handle shorthand 'n' for props
	if nStr := values.Get("n"); nStr != "" {
		props, err := strconv.Atoi(nStr)
		if err != nil {
			return params, fmt.Errorf("invalid n parameter: %w", err)
		}
		if props <= 0 {
			return params, fmt.Errorf("n must be positive, got %d", props)
		}
		params.Props = props
	}

	// Parse height
	if heightStr := values.Get("height"); heightStr != "" {
		minHeight, maxHeight, err := parseHeightRange(heightStr)
		if err != nil {
			return params, fmt.Errorf("invalid height parameter: %w", err)
		}
		if minHeight != maxHeight {
			return params, fmt.Errorf("diagram requires a single height, got range %d-%d", minHeight, maxHeight)
		}
		params.Height = int(maxHeight)
	}

	// Handle shorthand 'h' for height
	if hStr := values.Get("h"); hStr != "" {
		minHeight, maxHeight, err := parseHeightRange(hStr)
		if err != nil {
			return params, fmt.Errorf("invalid h parameter: %w", err)
		}
		if minHeight != maxHeight {
			return params, fmt.Errorf("diagram requires a single height, got range %d-%d", minHeight, maxHeight)
		}
		params.Height = int(maxHeight)
	}

	// Calculate height if not provided
	if params.Height == 0 {
		params.Height = params.Props + 2
	}

	return params, nil
}

// ParseGenerateParams parses URL query parameters for pattern generation
func ParseGenerateParams(values url.Values) (service.GenerateParams, error) {
	params := service.GenerateParams{
		Props:          3, // default
		MinPeriod:      3, // default
		MaxPeriod:      3, // default
		MinHeight:      0, // will be calculated if not provided
		MaxHeight:      0, // will be calculated if not provided
		ExcludeHeights: []siteswap.Height{},
		Filters:        []service.FilterSpec{},
	}

	// Parse props
	if propsStr := values.Get("props"); propsStr != "" {
		props, err := strconv.Atoi(propsStr)
		if err != nil {
			return params, fmt.Errorf("invalid props parameter: %w", err)
		}
		if props <= 0 {
			return params, fmt.Errorf("props must be positive, got %d", props)
		}
		params.Props = props
	}

	// Handle shorthand 'n' for props
	if nStr := values.Get("n"); nStr != "" {
		props, err := strconv.Atoi(nStr)
		if err != nil {
			return params, fmt.Errorf("invalid n parameter: %w", err)
		}
		if props <= 0 {
			return params, fmt.Errorf("n must be positive, got %d", props)
		}
		params.Props = props
	}

	// Parse period
	periodStr := values.Get("period")
	if periodStr == "" {
		periodStr = values.Get("p") // shorthand
	}
	if periodStr == "" {
		periodStr = "3" // default
	}

	minPeriod, maxPeriod, err := ParsePeriodRange(periodStr)
	if err != nil {
		return params, fmt.Errorf("invalid period parameter: %w", err)
	}
	params.MinPeriod = minPeriod
	params.MaxPeriod = maxPeriod

	// Parse height
	heightStr := values.Get("height")
	if heightStr == "" {
		heightStr = values.Get("h") // shorthand
	}

	if heightStr != "" {
		minHeight, maxHeight, err := parseHeightRange(heightStr)
		if err != nil {
			return params, fmt.Errorf("invalid height parameter: %w", err)
		}
		params.MinHeight = minHeight
		params.MaxHeight = maxHeight
	} else {
		// Use heuristic: props + 2
		defaultHeight := siteswap.Height(params.Props + 2)
		params.MinHeight = defaultHeight
		params.MaxHeight = defaultHeight
	}

	// Parse exclude heights
	if excludeStr := values.Get("exclude"); excludeStr != "" {
		excludeHeights, err := ParseHeightList(excludeStr)
		if err != nil {
			return params, fmt.Errorf("invalid exclude parameter: %w", err)
		}
		params.ExcludeHeights = excludeHeights
	}

	// Parse filters
	if filterStr := values.Get("filter"); filterStr != "" {
		filters, err := parseFilters(filterStr)
		if err != nil {
			return params, fmt.Errorf("invalid filter parameter: %w", err)
		}
		params.Filters = filters
	}

	return params, nil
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

// parseFilters parses filter specifications in the format "criteria1=type1,criteria2=type2"
func parseFilters(filterStr string) ([]service.FilterSpec, error) {
	if filterStr == "" {
		return nil, nil
	}

	var specs []service.FilterSpec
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

		specs = append(specs, service.FilterSpec{
			Criteria: criteriaName,
			Type:     filterTypeStr,
		})
	}

	return specs, nil
}
