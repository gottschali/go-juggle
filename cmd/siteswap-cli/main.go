// CLI entry point for siteswap operations
package main

import (
	"flag"
	"fmt"
	"log"
	"os"
	"strings"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// FilterSpec represents a filter specification with criteria name and type
type FilterSpec struct {
	Criteria FilterCriteria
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
			return nil, fmt.Errorf("invalid filter type in %s: %v", pair, err)
		}

		// Create criteria based on name
		var criteria FilterCriteria
		switch criteriaName {
		case "prime":
			criteria = PrimeCriteria{}
		case "excited":
			criteria = ExcitedCriteria{}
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

// FilterCriteria represents a criterion for filtering siteswaps
type FilterCriteria interface {
	// Test returns true if the siteswap matches the criteria
	Test(s *siteswap.VanillaSiteswap) bool
	// Name returns the name of the criteria for error messages
	Name() string
}

// PrimeCriteria filters based on whether siteswaps are prime
type PrimeCriteria struct{}

func (pc PrimeCriteria) Test(s *siteswap.VanillaSiteswap) bool {
	return s.Prime()
}

func (pc PrimeCriteria) Name() string {
	return "prime"
}

// ExcitedCriteria filters based on whether siteswaps are excited
type ExcitedCriteria struct{}

func (ec ExcitedCriteria) Test(s *siteswap.VanillaSiteswap) bool {
	return s.Excited()
}

func (ec ExcitedCriteria) Name() string {
	return "excited"
}

// applyFilter filters siteswaps based on the given criteria and filter type
func applyFilter(siteswaps []*siteswap.VanillaSiteswap, criteria FilterCriteria, ft FilterType) []*siteswap.VanillaSiteswap {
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
  %s diagram -n 3 -h 5      # Generate state diagram for 3 props, height 5
  %s generate -n 3 -p 4 -h 5     # Generate siteswaps for 3 props, period 4, height 5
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
	fs.IntVar(&height, "height", 5, "Maximum throw height")
	fs.IntVar(&height, "h", 5, "Maximum throw height (shorthand)")

	fs.Usage = func() {
		fmt.Fprintf(os.Stderr, `Usage: %s diagram [options]

Generate a siteswap state diagram

Options:
`, os.Args[0])
		fs.PrintDefaults()
		fmt.Fprintf(os.Stderr, `
Examples:
  %s diagram                  # 3 props, height 5 (defaults)
  %s diagram -n 4             # 4 props, height 5
  %s diagram -n 3 -h 7        # 3 props, height 7
  %s diagram -props 4 -height 6  # 4 props, height 6
`, os.Args[0], os.Args[0], os.Args[0], os.Args[0])
	}

	fs.Parse(args)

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
	var props, period int
	var height int
	var filter string

	fs.IntVar(&props, "props", 3, "Number of props (balls)")
	fs.IntVar(&props, "n", 3, "Number of props (balls) (shorthand)")
	fs.IntVar(&period, "period", 3, "Period of the siteswap")
	fs.IntVar(&period, "p", 3, "Period of the siteswap (shorthand)")
	fs.IntVar(&height, "height", 5, "Maximum throw height")
	fs.IntVar(&height, "h", 5, "Maximum throw height (shorthand)")
	fs.StringVar(&filter, "filter", "", "Filter patterns: criteria1=type1,criteria2=type2 (criteria: prime, excited; types: include, exclude, only)")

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
    
    Excited patterns don't visit the ground state (all balls in hand).
    Ground patterns visit the ground state during execution.

Examples:
  %s generate                          # 3 props, period 3, height 5 (defaults)
  %s generate -n 4                     # 4 props, period 3, height 5
  %s generate -n 3 -p 4 -h 7           # 3 props, period 4, height 7
  %s generate -filter prime=only       # Only prime patterns
  %s generate -filter excited=exclude  # Only ground patterns (exclude excited)
  %s generate -filter prime=only,excited=exclude  # Prime ground patterns
`, os.Args[0], os.Args[0], os.Args[0], os.Args[0], os.Args[0], os.Args[0])
	}

	fs.Parse(args)

	// Parse filter specifications
	filterSpecs, err := parseFilters(filter)
	if err != nil {
		log.Fatalf("Error parsing filters: %v", err)
	}

	// Generate and print the siteswaps
	siteswaps, err := siteswap.Generate(uint(props), uint(period), siteswap.Height(height))
	if err != nil {
		log.Fatalf("Error: %v", err)
	}

	// Apply filters in sequence
	for _, spec := range filterSpecs {
		siteswaps = applyFilter(siteswaps, spec.Criteria, spec.Type)
	}

	if len(siteswaps) == 0 {
		fmt.Println("No siteswaps found with the given parameters.")
		return
	}

	fmt.Printf("Found %d siteswap(s):\n", len(siteswaps))
	for _, s := range siteswaps {
		fmt.Println(s.String())
	}
}
