// CLI entry point for siteswap operations
package main

import (
	"flag"
	"fmt"
	"log"
	"math"
	"os"
	"slices"
	"strconv"
	"strings"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// FilterSpec represents a filter specification with criteria name and type
type FilterSpec struct {
	Criteria filterCriteria
	Type     FilterType
}

// parseFilters parses filter specifications in the format "criteria1=type1,criteria2=type2"
func parseFilters(filterStr string) ([]FilterSpec, error) {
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

		// Parse filter type
		filterType, err := parseFilterType(filterTypeStr)
		if err != nil {
			return nil, fmt.Errorf("invalid filter type in %s: %w", pair, err)
		}

		// Create criteria based on name
		var criteria filterCriteria
		switch criteriaName {
		case "prime":
			criteria = primeCriteria{}
		case "excited":
			criteria = excitedCriteria{}
		default:
			return nil, fmt.Errorf("unknown filter criteria: %s (valid: prime, excited)", criteriaName)
		}

		specs = append(specs, FilterSpec{
			Criteria: criteria,
			Type:     filterType,
		})
	}

	return specs, nil
}

// parseRange parses specifications in formats "5", "3-5", "-5" (0-5), or "5-" (5-MaxInt)
// Also supports height characters like "a" (10), "b" (11), etc.
func parseRange(rangeStr string) (int, int, error) {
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
		return 0, 0, fmt.Errorf("invalid range format: %s (expected format: min-max, -max, or min-)", rangeStr)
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

// parseHeightRange parses height specifications with validation that heights must be positive
func parseHeightRange(rangeStr string) (minHeight siteswap.Height, maxHeight siteswap.Height, err error) {
	low, high, err := parseRange(rangeStr)
	if err != nil {
		return 0, 0, err
	}
	minHeight = siteswap.Height(low)
	maxHeight = siteswap.Height(high)
	if minHeight > maxHeight {
		return 0, 0, fmt.Errorf("minimum height (%d) cannot be greater than maximum height (%d)", minHeight, maxHeight)
	}
	return
}

// parsePeriodRange parses period specifications with validation that periods must be positive
func parsePeriodRange(rangeStr string) (int, int, error) {
	low, high, err := parseRange(rangeStr)
	if err != nil {
		return 0, 0, err
	}
	// For periods, only adjust min if it's from "-X" format (implicit 0)
	// If user explicitly specified "0" or "0-X", that should error
	if strings.HasPrefix(rangeStr, "-") && low == 0 {
		low = 1
	}

	// Periods must be positive (not zero)
	if low <= 0 || high <= 0 {
		return 0, 0, fmt.Errorf("periods must be positive")
	}

	return low, high, nil
}

// parseHeightList parses a comma-separated list of heights in formats "1,2,a,b"
// Supports both integers and height characters like "a" (10), "b" (11), etc.
func parseHeightList(listStr string) ([]siteswap.Height, error) {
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

// FilterType represents the type of filtering to apply to siteswaps
type FilterType string

const (
	// FilterInclude includes all siteswaps (no filtering)
	FilterInclude FilterType = "include"
	// FilterExclude excludes matching siteswaps
	FilterExclude FilterType = "exclude"
	// FilterOnly keeps only matching siteswaps
	FilterOnly FilterType = "only"
)

// filterCriteria represents a criterion for filtering siteswaps
type filterCriteria interface {
	// Test returns true if the siteswap matches the criteria
	Test(s *siteswap.VanillaSiteswap) bool
	// Name returns the name of the criteria for error messages
	Name() string
}

// primeCriteria filters based on whether siteswaps are prime
type primeCriteria struct{}

func (pc primeCriteria) Test(s *siteswap.VanillaSiteswap) bool {
	return s.Prime()
}

func (pc primeCriteria) Name() string {
	return "prime"
}

// excitedCriteria filters based on whether siteswaps are excited
type excitedCriteria struct{}

func (ec excitedCriteria) Test(s *siteswap.VanillaSiteswap) bool {
	return s.Excited()
}

func (ec excitedCriteria) Name() string {
	return "excited"
}

// applyFilter filters siteswaps based on the given criteria and filter type
func applyFilter(siteswaps []*siteswap.VanillaSiteswap,
	criteria filterCriteria, ft FilterType) []*siteswap.VanillaSiteswap {
	var filtered []*siteswap.VanillaSiteswap
	for _, s := range siteswaps {
		matches := criteria.Test(s)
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
		filtered = append(filtered, s)
	}
	return filtered
}

func main() {
	if len(os.Args) < 2 {
		printUsage()
		os.Exit(1)
	}

	switch os.Args[1] {
	case "diagram":
		diagramCmd(os.Args[2:])
	case "generate":
		generateCmd(os.Args[2:])
	case "help", "-h", "--help":
		printUsage()
	default:
		fmt.Fprintf(os.Stderr, "Unknown command: %s\n\n", os.Args[1])
		printUsage()
		os.Exit(1)
	}
}

func printUsage() {
	fmt.Fprintf(os.Stderr, `siteswap-cli - A command-line tool for siteswap juggling patterns

Usage:
  %s <command> [options]

Commands:
  diagram     Generate a siteswap state diagram
  generate    Generate siteswap patterns
  help        Show this help message

Use "%s <command> -h" for more information about a specific command.

Examples:
  %s diagram -n 3              # Generate state diagram for 3 props, height auto-calculated
  %s generate -n 3 -p 4        # Generate siteswaps for 3 props, period 4, height auto-calculated
`, os.Args[0], os.Args[0], os.Args[0], os.Args[0])
}

// parseFilterType converts a string filter value to a FilterType, returning an error for invalid values
func parseFilterType(filterValue string) (FilterType, error) {
	switch filterValue {
	case string(FilterInclude):
		return FilterInclude, nil
	case string(FilterExclude):
		return FilterExclude, nil
	case string(FilterOnly):
		return FilterOnly, nil
	default:
		return "", fmt.Errorf("invalid filter value: %s (valid: include, exclude, only)", filterValue)
	}
}

// diagramCmd handles the diagram subcommand
func diagramCmd(args []string) {
	fs := flag.NewFlagSet("diagram", flag.ExitOnError)
	var props int
	var height string

	fs.IntVar(&props, "props", 3, "Number of props (balls)")
	fs.IntVar(&props, "n", 3, "Number of props (balls) (shorthand)")
	fs.StringVar(&height, "height", "", "Maximum throw height (single: 7, range: 3-7, -7: 0-7, 7-: 7-∞)")
	fs.StringVar(&height, "h", "", "Maximum throw height (shorthand)")

	fs.Usage = func() {
		fmt.Fprintf(os.Stderr, `Usage: %s diagram [options]

Generate a siteswap state diagram

Options:
`, os.Args[0])
		fs.PrintDefaults()
		fmt.Fprintf(os.Stderr, `
Examples:
  %s diagram                  # default 3 props, height 5
  %s diagram -n 3 -h 7        # 3 props, height 7
  %s diagram -n 3 -h -7       # 3 props, height 7 (uses max of range 0-7)
  %s diagram -props 4 -height 6  # 4 props, height 6
`, os.Args[0], os.Args[0], os.Args[0], os.Args[0])
	}

	if err := fs.Parse(args); err != nil {
		log.Fatalf("Error: %v", err)
	}

	// Calculate height if not provided, then parse height range
	var minHeight, maxHeight siteswap.Height
	if height == "" {
		// Use heuristic: props + 2 gives good coverage
		maxHeight = siteswap.Height(props + 2)
	} else {
		var err error
		minHeight, maxHeight, err = parseHeightRange(height)
		if err != nil {
			log.Fatalf("Error parsing height: %v", err)
		}
		if minHeight != maxHeight {
			log.Fatalf("Diagram requires a single height, got range %d-%d", minHeight, maxHeight)
		}
	}

	// For diagrams, we only use the minimum height (single diagram)
	effectiveHeight := maxHeight

	// Log parameters to stderr
	fmt.Fprintf(os.Stderr, "Generating diagram with props=%d, height=%d\n", props, effectiveHeight)

	// Generate and print the diagram
	diagram, err := siteswap.Diagram(props, int(effectiveHeight))
	if err != nil {
		log.Fatalf("Error: %v", err)
	}
	fmt.Print(diagram)
}

// generateCmd handles the generate subcommand
func generateCmd(args []string) {
	fs := flag.NewFlagSet("generate", flag.ExitOnError)
	var props int
	var period string
	var height string
	var filter string
	var exclude string

	fs.IntVar(&props, "props", 3, "Number of props (balls)")
	fs.IntVar(&props, "n", 3, "Number of props (balls) (shorthand)")
	fs.StringVar(&period, "period", "3", "Period of the siteswap (single: 5, range: 3-5, -5: 1-5, 5-: 5-∞)")
	fs.StringVar(&period, "p", "3", "Period of the siteswap (shorthand)")
	fs.StringVar(&height, "height", "", "Maximum throw height (single: 7, range: 3-7, -7: 0-7, 7-: 7-∞)")
	fs.StringVar(&height, "h", "", "Maximum throw height (shorthand)")
	fs.StringVar(&filter, "filter", "", "Filter patterns: criteria1=type1,criteria2=type2")
	fs.StringVar(&exclude, "exclude", "", "Exclude specific heights (comma-separated): 1,2,a,b")

	fs.Usage = func() {
		fmt.Fprintf(os.Stderr, `Usage: %s generate [options]

Generate vanilla siteswap patterns

Options:
`, os.Args[0])
		fs.PrintDefaults()
		fmt.Fprintf(os.Stderr, `
Filter options:
  -filter format: criteria1=type1,criteria2=type2
  
  Available criteria:
    prime    - Filter by prime/composite property
    excited  - Filter by excited/ground property
    
  Available types:
    include  - Include all patterns (default if not specified)
    exclude  - Exclude matching patterns
    only     - Include only matching patterns
    
  Definitions:
    Prime patterns visit each state only once (no loops in state graph).
    Composite patterns visit some states multiple times.
    
    Excited patterns don't visit the ground state.
    Ground patterns visit the ground state during execution.

Examples:
  %s generate -n 3 -p 4                    # 3 props, period 4, height 5 as heuristic
  %s generate -n 3 -p 3-5                  # 3 props, periods 3-5
  %s generate -n 3 -h -7 -exclude 1,2      # 3 props, heights 0,3,4,5,6,7 (excludes 1 and 2)
  %s generate -n 10 -h b-                  # 10 props, heights 11 and up
  %s generate -filter prime=only           # Only prime patterns
  %s generate -filter excited=exclude      # Only ground patterns (exclude excited)
  %s generate -filter prime=only,excited=exclude  # Prime ground patterns
`, os.Args[0], os.Args[0], os.Args[0], os.Args[0], os.Args[0], os.Args[0], os.Args[0])
	}

	if err := fs.Parse(args); err != nil {
		log.Fatalf("Error: %v", err)
	}

	// Parse period range
	minPeriod, maxPeriod, err := parsePeriodRange(period)
	if err != nil {
		log.Fatalf("Error parsing period: %v", err)
	}

	// Calculate height if not provided, then parse height range
	var minHeight, maxHeight siteswap.Height
	if height == "" {
		// Use heuristic: props + 2 gives good coverage
		defaultHeight := siteswap.Height(props + 2)
		minHeight, maxHeight = defaultHeight, defaultHeight
	} else {
		minHeight, maxHeight, err = parseHeightRange(height)
		if err != nil {
			log.Fatalf("Error parsing height: %v", err)
		}
	}

	// Parse exclude heights
	excludeHeights, err := parseHeightList(exclude)
	if err != nil {
		log.Fatalf("Error parsing exclude heights: %v", err)
	}
	var heightDesc string
	if minHeight == maxHeight {
		heightDesc = fmt.Sprintf("height=%d", minHeight)
	} else if maxHeight == math.MaxInt {
		heightDesc = fmt.Sprintf("height=%d-∞", minHeight)
	} else {
		heightDesc = fmt.Sprintf("height=%d-%d", minHeight, maxHeight)
	}
	heightDesc = fmt.Sprintf("%s exclude=%v", heightDesc, excludeHeights)

	// Parse filter specifications
	filterSpecs, err := parseFilters(filter)
	if err != nil {
		log.Fatalf("Error parsing filters: %v", err)
	}

	// Log parameters to stderr
	filterDesc := "none"
	if len(filterSpecs) > 0 {
		var parts []string
		for _, spec := range filterSpecs {
			parts = append(parts, fmt.Sprintf("%s=%s", spec.Criteria.Name(), spec.Type))
		}
		filterDesc = strings.Join(parts, ",")
	}

	var periodDesc string
	if minPeriod == maxPeriod {
		periodDesc = fmt.Sprintf("period=%d", minPeriod)
	} else {
		periodDesc = fmt.Sprintf("periods=%d-%d", minPeriod, maxPeriod)
	}

	fmt.Fprintf(os.Stderr, "Generating patterns with props=%d, %s, %s, filters=%s\n",
		props, periodDesc, heightDesc, filterDesc)

	g := siteswap.NewGenerator(props, minPeriod, minHeight)
	g = g.WithPeriodRange(minPeriod, maxPeriod)
	allowed := allowedHeights(minHeight, maxHeight, excludeHeights)
	g = g.WithHeights(allowed)
	siteswaps, err := g.Generate()
	if err != nil {
		log.Fatalf("Error while generating: %v", err)
	}

	// Apply filters in sequence
	for _, spec := range filterSpecs {
		siteswaps = applyFilter(siteswaps, spec.Criteria, spec.Type)
	}

	if len(siteswaps) == 0 {
		fmt.Println("No siteswaps found with the given parameters.")
		return
	}
	for _, s := range siteswaps {
		fmt.Println(s.String())
	}
	if len(siteswaps) > 0 {
		fmt.Fprintf(os.Stderr, "Found %d siteswaps\n", len(siteswaps))
	}
}

func allowedHeights(minHeight, maxHeight siteswap.Height, exclude []siteswap.Height) []siteswap.Height {
	heights := make([]siteswap.Height, 0, maxHeight-minHeight+1)
	for h := minHeight; h <= maxHeight; h++ {
		if !slices.Contains(exclude, h) {
			heights = append(heights, h)
		}
	}
	return heights
}
