// CLI entry point for siteswap operations using the service layer
package main

import (
	"flag"
	"fmt"
	"log"
	"math"
	"os"
	"strings"

	"github.com/gottschali/go-juggle/internal/params"
	"github.com/gottschali/go-juggle/internal/service"
)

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
	case "info":
		infoCmd(os.Args[2:])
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
  info        Analyze a siteswap pattern
  help        Show this help message

Use "%s <command> -h" for more information about a specific command.

Examples:
  %s diagram -n 3              # Generate state diagram for 3 props, height auto-calculated
  %s generate -n 3 -p 4        # Generate siteswaps for 3 props, period 4, height auto-calculated
  %s info 531                  # Analyze the siteswap pattern "531"
`, os.Args[0], os.Args[0], os.Args[0], os.Args[0], os.Args[0])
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

	// Build query string from CLI flags
	queryParts := []string{}
	if props != 3 {
		queryParts = append(queryParts, fmt.Sprintf("props=%d", props))
	}
	if height != "" {
		queryParts = append(queryParts, fmt.Sprintf("height=%s", height))
	}

	// Parse using the same logic as the API
	queryStr := strings.Join(queryParts, "&")
	queryVals, err := parseQueryString(queryStr)
	if err != nil {
		log.Fatalf("Error parsing parameters: %v", err)
	}

	diagramParams, err := params.ParseDiagramParams(queryVals)
	if err != nil {
		log.Fatalf("Error parsing diagram parameters: %v", err)
	}

	// Log parameters to stderr
	fmt.Fprintf(os.Stderr, "Generating diagram with props=%d, height=%d\n", diagramParams.Props, diagramParams.Height)

	// Use the service
	siteswapService := service.NewSiteswapService()
	result, err := siteswapService.GenerateDiagram(diagramParams)
	if err != nil {
		log.Fatalf("Error: %v", err)
	}

	fmt.Print(result.Diagram)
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
  %s generate -n 3 -p 4 -h -5                   # 3 props, period 4, heights up to 5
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

	// Build query string from CLI flags
	queryParts := []string{}
	if props != 3 {
		queryParts = append(queryParts, fmt.Sprintf("props=%d", props))
	}
	if period != "3" {
		queryParts = append(queryParts, fmt.Sprintf("period=%s", period))
	}
	if height != "" {
		queryParts = append(queryParts, fmt.Sprintf("height=%s", height))
	}
	if filter != "" {
		queryParts = append(queryParts, fmt.Sprintf("filter=%s", filter))
	}
	if exclude != "" {
		queryParts = append(queryParts, fmt.Sprintf("exclude=%s", exclude))
	}

	// Parse using the same logic as the API
	queryStr := strings.Join(queryParts, "&")
	queryVals, err := parseQueryString(queryStr)
	if err != nil {
		log.Fatalf("Error parsing parameters: %v", err)
	}

	generateParams, err := params.ParseGenerateParams(queryVals)
	if err != nil {
		log.Fatalf("Error parsing generate parameters: %v", err)
	}

	// Log parameters to stderr
	filterDesc := "none"
	if len(generateParams.Filters) > 0 {
		var parts []string
		for _, spec := range generateParams.Filters {
			parts = append(parts, fmt.Sprintf("%s=%s", spec.Criteria, spec.Type))
		}
		filterDesc = strings.Join(parts, ",")
	}

	var periodDesc string
	if generateParams.MinPeriod == generateParams.MaxPeriod {
		periodDesc = fmt.Sprintf("period=%d", generateParams.MinPeriod)
	} else {
		periodDesc = fmt.Sprintf("periods=%d-%d", generateParams.MinPeriod, generateParams.MaxPeriod)
	}

	var heightDesc string
	if generateParams.MinHeight == generateParams.MaxHeight {
		heightDesc = fmt.Sprintf("height=%d", generateParams.MinHeight)
	} else if generateParams.MaxHeight == math.MaxInt {
		heightDesc = fmt.Sprintf("height=%d-∞", generateParams.MinHeight)
	} else {
		heightDesc = fmt.Sprintf("height=%d-%d", generateParams.MinHeight, generateParams.MaxHeight)
	}
	heightDesc = fmt.Sprintf("%s exclude=%v", heightDesc, generateParams.ExcludeHeights)

	fmt.Fprintf(os.Stderr, "Generating patterns with props=%d, %s, %s, filters=%s\n",
		generateParams.Props, periodDesc, heightDesc, filterDesc)

	// Use the service
	siteswapService := service.NewSiteswapService()
	result, err := siteswapService.GeneratePatterns(generateParams)
	if err != nil {
		log.Fatalf("Error: %v", err)
	}

	if len(result.Siteswaps) == 0 {
		fmt.Println("No siteswaps found with the given parameters.")
		return
	}

	for _, s := range result.Siteswaps {
		fmt.Println(s)
	}

	if len(result.Siteswaps) > 0 {
		fmt.Fprintf(os.Stderr, "Found %d siteswaps\n", result.Count)
	}
}

// infoCmd handles the info subcommand
func infoCmd(args []string) {
	if len(args) == 0 {
		fmt.Fprintf(os.Stderr, "Error: siteswap pattern is required\n\n")
		fmt.Fprintf(os.Stderr, "Usage: %s info <pattern>\n\n", os.Args[0])
		fmt.Fprintf(os.Stderr, "Examples:\n")
		fmt.Fprintf(os.Stderr, "  %s info 531\n", os.Args[0])
		fmt.Fprintf(os.Stderr, "  %s info 97531\n", os.Args[0])
		fmt.Fprintf(os.Stderr, "  %s info \"(4,4)(4,0)\"\n", os.Args[0])
		os.Exit(1)
	}

	pattern := args[0]

	siteswapService := service.NewSiteswapService()
	result := siteswapService.GetSiteswapInfo(pattern)

	fmt.Printf("%-12s %s\n", "Pattern:", result.Pattern)

	if !result.Valid {
		fmt.Printf("%-12s No\n", "Valid:")
		fmt.Printf("%-12s %s\n", "Error:", result.Error)
		return
	}

	fmt.Printf("%-12s Yes\n", "Valid:")
	fmt.Printf("%-12s %d\n", "Props:", result.Props)
	fmt.Printf("%-12s %d\n", "Period:", result.Period)
	fmt.Printf("%-12s %d\n", "Max Height:", result.MaxHeight)
	fmt.Printf("%-12s %t\n", "Prime:", result.IsPrime)
	fmt.Printf("%-12s %t\n", "Excited:", result.IsExcited)
	fmt.Printf("%-12s %d\n", "Jugglers:", result.Jugglers)
	fmt.Printf("%-12s\n", "States:")
	for i, state := range result.States {
		fmt.Printf("  %2d: %s\n", i, state)
	}
}

// parseQueryString is a simple helper to convert query string to url.Values for testing
func parseQueryString(query string) (map[string][]string, error) {
	values := make(map[string][]string)
	if query == "" {
		return values, nil
	}

	pairs := strings.Split(query, "&")
	for _, pair := range pairs {
		parts := strings.SplitN(pair, "=", 2)
		if len(parts) != 2 {
			continue
		}
		key, value := parts[0], parts[1]
		values[key] = append(values[key], value)
	}
	return values, nil
}
