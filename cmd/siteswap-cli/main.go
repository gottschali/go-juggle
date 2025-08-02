// CLI entry point for siteswap operations
package main

import (
	"flag"
	"fmt"
	"log"
	"os"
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

// parseRange parses specifications in formats "5" or "3-5"
func parseRange(rangeStr string) (int, int, error) {
	if rangeStr == "" {
		return 0, 0, fmt.Errorf("empty specification")
	}

	if strings.Contains(rangeStr, "-") {
		// Range format: "3-5"
		parts := strings.Split(rangeStr, "-")
		if len(parts) != 2 {
			return 0, 0, fmt.Errorf("invalid range format: %s (expected format: min-max)", rangeStr)
		}

		minStr := strings.TrimSpace(parts[0])
		maxStr := strings.TrimSpace(parts[1])

		minRange, err := strconv.Atoi(minStr)
		if err != nil {
			return 0, 0, fmt.Errorf("invalid minimum value: %s", minStr)
		}

		maxRange, err := strconv.Atoi(maxStr)
		if err != nil {
			return 0, 0, fmt.Errorf("invalid maximum value: %s", maxStr)
		}

		if minRange <= 0 || maxRange <= 0 {
			return 0, 0, fmt.Errorf("values must be positive")
		}

		if minRange > maxRange {
			return 0, 0, fmt.Errorf("minimum value (%d) cannot be greater than maximum value (%d)", minRange, maxRange)
		}

		return minRange, maxRange, nil
	}
	// Single value format: "5"
	value, err := strconv.Atoi(strings.TrimSpace(rangeStr))
	if err != nil {
		return 0, 0, fmt.Errorf("invalid value: %s", rangeStr)
	}

	if value <= 0 {
		return 0, 0, fmt.Errorf("value must be positive")
	}

	return value, value, nil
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
	var props, height int

	fs.IntVar(&props, "props", 3, "Number of props (balls)")
	fs.IntVar(&props, "n", 3, "Number of props (balls) (shorthand)")
	fs.IntVar(&height, "height", 0, "Maximum throw height")
	fs.IntVar(&height, "h", 0, "Maximum throw height (shorthand)")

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
  %s diagram -props 4 -height 6  # 4 props, height 6
`, os.Args[0], os.Args[0], os.Args[0])
	}

	if err := fs.Parse(args); err != nil {
		log.Fatalf("Error: %v", err)
	}

	// Calculate height if not provided
	if height == 0 {
		height = props + 2 // Common heuristic: props + 2 gives good coverage
	}

	// Log parameters to stderr
	fmt.Fprintf(os.Stderr, "Generating diagram with props=%d, height=%d\n", props, height)

	// Generate and print the diagram
	diagram, err := siteswap.Diagram(props, height)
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
	var height int
	var filter string

	fs.IntVar(&props, "props", 3, "Number of props (balls)")
	fs.IntVar(&props, "n", 3, "Number of props (balls) (shorthand)")
	fs.StringVar(&period, "period", "3", "Period of the siteswap (single: 5, range: 3-5)")
	fs.StringVar(&period, "p", "3", "Period of the siteswap (shorthand)")
	fs.IntVar(&height, "height", 0, "Maximum throw height")
	fs.IntVar(&height, "h", 0, "Maximum throw height (shorthand)")
	fs.StringVar(&filter, "filter", "", "Filter patterns: criteria1=type1,criteria2=type2")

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
  %s generate -filter prime=only           # Only prime patterns
  %s generate -filter excited=exclude      # Only ground patterns (exclude excited)
  %s generate -filter prime=only,excited=exclude  # Prime ground patterns
`, os.Args[0], os.Args[0], os.Args[0], os.Args[0], os.Args[0])
	}

	if err := fs.Parse(args); err != nil {
		log.Fatalf("Error: %v", err)
	}

	// Calculate height if not provided
	if height == 0 {
		height = props + 2 // Common heuristic: props + 2 gives good coverage
	}

	// Parse period range
	minPeriod, maxPeriod, err := parseRange(period)
	if err != nil {
		log.Fatalf("Error parsing period: %v", err)
	}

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
	fmt.Fprintf(os.Stderr, "Generating patterns with props=%d, %s, height=%d, filters=%s\n",
		props, periodDesc, height, filterDesc)

	g := siteswap.NewGenerator(props, minPeriod, siteswap.Height(height))
	g = g.WithPeriodRange(minPeriod, maxPeriod)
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
