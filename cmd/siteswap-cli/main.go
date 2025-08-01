// CLI entry point for siteswap operations
package main

import (
	"flag"
	"fmt"
	"log"
	"os"

	"github.com/gottschali/go-juggle/pkg/siteswap"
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

	fs.IntVar(&props, "props", 3, "Number of props (balls)")
	fs.IntVar(&props, "n", 3, "Number of props (balls) (shorthand)")
	fs.IntVar(&period, "period", 3, "Period of the siteswap")
	fs.IntVar(&period, "p", 3, "Period of the siteswap (shorthand)")
	fs.IntVar(&height, "height", 5, "Maximum throw height")
	fs.IntVar(&height, "h", 5, "Maximum throw height (shorthand)")

	fs.Usage = func() {
		fmt.Fprintf(os.Stderr, `Usage: %s generate [options]

Generate vanilla siteswap patterns

Options:
`, os.Args[0])
		fs.PrintDefaults()
		fmt.Fprintf(os.Stderr, `
Examples:
  %s generate                    # 3 props, period 3, height 5 (defaults)
  %s generate -n 4               # 4 props, period 3, height 5
  %s generate -n 3 -p 4 -h 7     # 3 props, period 4, height 7
  %s generate -props 4 -period 5 -height 6  # 4 props, period 5, height 6
`, os.Args[0], os.Args[0], os.Args[0], os.Args[0])
	}

	fs.Parse(args)

	// Generate and print the siteswaps
	siteswaps, err := siteswap.Generate(uint(props), uint(period), siteswap.Height(height))
	if err != nil {
		log.Fatalf("Error: %v", err)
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
