package siteswapsvc

import (
	"fmt"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// parseSortSpec parses sorting specifications in the format "kind:direction,kind2:direction2"
// For the direction part, "asc" or "desc" can be used. Defaults to ascending if omitted.
func parseSortSpec(sortSpec string) ([]compare, error) {
	if sortSpec == "" {
		return nil, nil
	}
	var specs []compare
	for pair := range strings.SplitSeq(sortSpec, ",") {
		parts := strings.Split(strings.TrimSpace(pair), "=")
		kind := strings.TrimSpace(parts[0])
		desc := false
		if len(parts) > 2 {
			return nil, fmt.Errorf("invalid filter format: %s (expected format: criteria=type)", pair)
		} else if len(parts) == 2 {
			descS := strings.ToLower(strings.TrimSpace(parts[1]))
			if descS == "desc" {
				desc = true
			} else if descS != "asc" {
				return nil, fmt.Errorf("invalid sort direction: %s (valid: ASC, DESC)", descS)
			}
		}
		// check if kind can be mapped to SortKind
		var c compare
		switch kind {
		case "props":
			c = sortByProps
		case "period":
			c = sortByPeriod
		case "height":
			c = sortByHeight
		case criteriaExcited:
			c = sortByExcited
		case criteriaPrime:
			c = sortByPrime
		case "notation":
			c = sortByNotation
		case "difficulty":
			c = sortByDifficulty
		default:
			return nil, fmt.Errorf("unknown sort kind: %s", kind)
		}
		if desc {
			c = reverse(c)
		}
		specs = append(specs, c)
	}
	return specs, nil
}

// parseFilterType converts a string to FilterType
func (s *SiteswapService) parseFilterType(typeStr string) (FilterType, error) {
	switch typeStr {
	case string(FilterInclude):
		return FilterInclude, nil
	case string(FilterExclude):
		return FilterExclude, nil
	case string(FilterOnly):
		return FilterOnly, nil
	default:
		return "", fmt.Errorf("invalid filter type: %s (valid: include, exclude, only)", typeStr)
	}
}

// ParseFilter parses filter specifications in the format "criteria1=type1,criteria2=type2"
func ParseFilter(filterStr string) ([]FilterSpec, error) {
	if filterStr == "" {
		return nil, nil
	}
	var specs []FilterSpec
	for pair := range strings.SplitSeq(filterStr, ",") {
		parts := strings.Split(strings.TrimSpace(pair), "=")
		if len(parts) != 2 {
			return nil, fmt.Errorf("invalid filter format: %s (expected format: criteria=type)", pair)
		}

		criteriaName := strings.TrimSpace(parts[0])
		filterTypeStr := strings.TrimSpace(parts[1])

		// Validate criteria name
		if !slices.Contains(validFilterCriteria, criteriaName) {
			return nil, fmt.Errorf("unknown filter criteria: %s (valid: %s)",
				criteriaName, strings.Join(validFilterCriteria, ", "))
		}

		// Validate filter type
		if !slices.Contains([]string{string(FilterInclude), string(FilterExclude), string(FilterOnly)}, filterTypeStr) {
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

// ParseBoundedRange parses a range and ensures both bounds stay within the
// provided inclusive limits. It is used by the public HTTP API to reject
// open-ended ranges and oversized requests before they reach the generators.
func ParseBoundedRange(rangeStr string, minAllowed, maxAllowed int) (int, int, error) {
	low, high, err := ParseRange(rangeStr)
	if err != nil {
		return 0, 0, err
	}
	if low < minAllowed || high > maxAllowed {
		return 0, 0, fmt.Errorf("range must be within %d-%d", minAllowed, maxAllowed)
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
