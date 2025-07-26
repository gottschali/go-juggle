// CLI entry point for generating siteswap diagrams
package main

import (
	"flag"
	"fmt"
	"log"
	"os"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// Haskell (n!)
// ./gen 7 11  109.79s user 0.02s system 100% cpu 1:49.56 total

// My optimization:
// > $ hyperfine "./diagram -p 7 -h 11"
// Benchmark 1: ./diagram -p 7 -h 11
//   Time (mean ± σ):       2.9 ms ±   0.2 ms    [User: 2.4 ms, System: 0.7 ms]
//   Range (min … max):     2.5 ms …   4.2 ms    964 runs

// Will run ~3s for 15 20 or 5 20
// already becomes unreadable for large differences.
// maybe give a table for sensible values
func main() {
	var props, height int

	flag.IntVar(&props, "props", 3, "Number of props (balls)")
	flag.IntVar(&props, "p", 3, "Number of props (balls) (shorthand)")
	flag.IntVar(&height, "height", 5, "Maximum throw height")
	flag.IntVar(&height, "h", 5, "Maximum throw height (shorthand)")

	flag.Usage = func() {
		fmt.Fprintf(os.Stderr, `Usage: %s [options]

Generate a siteswap state diagram

Options:
`, os.Args[0])
		flag.PrintDefaults()
		fmt.Fprintf(os.Stderr, `
Examples:
  %s                  # 3 props, height 5 (defaults)
  %s -p 4             # 4 props, height 5
  %s -p 3 -h 7        # 3 props, height 7
  %s -props 4 -height 6  # 4 props, height 6
`, os.Args[0], os.Args[0], os.Args[0], os.Args[0])
	}

	flag.Parse()

	// Generate and print the diagram
	diagram, err := siteswap.Diagram(props, height)
	if err != nil {
		log.Fatalf("Error: %v", err)
	}
	fmt.Print(diagram)
}
