// CLI entry point for siteswap operations using the service layer
package main

import (
	"bufio"
	"fmt"
	"log"
	"os"
	"strings"

	"github.com/gottschali/go-juggle/internal/service"
	"github.com/gottschali/go-juggle/pkg/siteswap"
	"github.com/spf13/cobra"
)

var rootCmd = &cobra.Command{
	Use:   "siteswap-cli",
	Short: "siteswap analysis and generation tool",
	Long: `siteswap-cli is a command-line tool for analyzing and generating siteswap juggling patterns.

You can use it to generate siteswap patterns, create state diagrams, and analyze specific patterns.
Some commands allow you to pipe in patterns for processing.`,
	Args: cobra.ArbitraryArgs,
}

var diagramCmd = &cobra.Command{
	Use:   "diagram",
	Short: "Generate a text based siteswap state table.",
	Long: `Generate a text based siteswap state table for given number of props and max height.
	The top left is the gorund state. You can transition by picking any number in a column,
	and then following the arrows on the row until you reach a . on the diagonal.
	This can be repeated, by picking another number in the column of the new state.
	If you reach your starting state again, and have completed a full cycle, you have found a valid siteswap pattern :)`,
	Args: cobra.ArbitraryArgs,
	Run:  runDiagram,
}

var infoCmd = &cobra.Command{
	Use:   "info pattern",
	Short: "Get detailed information about a specific siteswap pattern.",
	Long: `Get detailed information about a specific siteswap pattern.
Examples:
  siteswap-cli info 531
  siteswap-cli info 97531
  siteswap-cli info "(4,2x)*"`,
	Args: cobra.ExactArgs(1),
	Run:  runInfo,
}

var generateCmd = &cobra.Command{
	Use:   "generate",
	Short: "Generate vanilla siteswap patterns.",
	Long: `Generate vanilla siteswap patterns with the specified options.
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
  generate -n 3 -p 4 -h -5                   # 3 props, period 4, heights up to 5
  generate -n 3 -p 3-5                  # 3 props, periods 3-5
  generate -n 3 -h -7 -exclude 1,2      # 3 props, heights 0,3,4,5,6,7 (excludes 1 and 2)
  generate -n 10 -h b-                  # 10 props, heights 11 and up
  generate -filter prime=only           # Only prime patterns
  generate -filter excited=exclude      # Only ground patterns (exclude excited)
  generate -filter prime=only,excited=exclude  # Prime ground patterns`,
	Run: runGenerate,
}

var transitionCmd = &cobra.Command{
	Use:   "transition pattern [...]",
	Short: "Get detailed information about a specific siteswap pattern.",
	Long:  `Get detailed information about a specific siteswap pattern.`,
	Args:  cobra.ArbitraryArgs,
	Run:   runTransition,
}

var statesCmd = &cobra.Command{
	Use:   "states",
	Short: "State enumeration and graph generation.",
	Long:  ` `,
	Args:  cobra.ArbitraryArgs,
}

var graphCmd = &cobra.Command{
	Use:   "graph [pattern]",
	Short: "State enumeration and graph generation.",
	Long:  ` `,
	Args:  cobra.ArbitraryArgs,
	Run:   runGraph,
}

var (
	props         string
	maxHeight     string
	heightRange   string
	period        string
	filter        string
	exclude       string
	showEntry     bool
	compressEdges bool
)

func init() {
	// maybe PersistenFlag for some of the common flags

	diagramCmd.Flags().StringVarP(&props, "props", "n", "3",
		"Number of props (balls)")
	diagramCmd.Flags().StringVarP(&maxHeight, "height", "H", "5",
		"Maximum throw height, e.g., 5 or a")

	graphCmd.Flags().StringVarP(&props, "props", "n", "3",
		"Number of props (balls)")
	graphCmd.Flags().StringVarP(&maxHeight, "height", "H", "5",
		"Maximum throw height, e.g., 5 or a")
	graphCmd.Flags().BoolVar(&compressEdges, "compress", false,
		"Compress edges in the graph")

	generateCmd.Flags().StringVarP(&props, "props", "n", "3",
		"Number of props (balls)")
	generateCmd.Flags().StringVarP(&heightRange, "height", "H", "-5",
		"Maximum throw height (single: 7, range: 3-7, -7: 0-7, 7-: 7-∞)")
	generateCmd.Flags().StringVarP(&period, "period", "p", "-3",
		"Period of the siteswap (single: 5, range: 3-5, -5: 1-5, 5-: 5-∞)")
	generateCmd.Flags().StringVarP(&filter, "filter", "f", "",
		"Filter patterns: criteria1=type1,criteria2=type2")
	generateCmd.Flags().StringVarP(&exclude, "exclude", "e", "",
		"Exclude specific heights (comma-separated): 1,2,a,b")
	generateCmd.Flags().BoolVar(&showEntry, "entry", false,
		"Show a minimal entry throw for the siteswap, e.g., 561 -> (5)561")

	statesCmd.AddCommand(graphCmd)
	rootCmd.AddCommand(diagramCmd, infoCmd, generateCmd, transitionCmd, statesCmd)
}

func runDiagram(_ *cobra.Command, _ []string) {
	sss := service.NewSiteswapService()
	result, err := sss.MakeDiagram(service.DiagramParams{
		Props:  props,
		Height: maxHeight,
	})
	fmt.Fprintf(os.Stderr, "Generated diagram with props=%d, height=%d\n", result.Props, result.Height)
	if err != nil {
		log.Fatalf("Error: %v", err)
	}
	fmt.Print(result.Diagram)
}

func runInfo(_ *cobra.Command, args []string) {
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
	if result.Normalized != "" {
		fmt.Printf("%-12s %s\n", "Normalized:", result.Normalized)
	}
	if result.Entry != "" {
		fmt.Printf("%-12s %s\n", "Entry:", result.Entry)
	}
	if result.Exit != "" {
		fmt.Printf("%-12s %s\n", "Exit:", result.Exit)
	}

	fmt.Printf("%-12s %s\n", "Composition:", strings.Join(result.Composition, ", "))

	orbits := siteswap.Map(result.Orbits, func(s []siteswap.Throw) string {
		return siteswap.JoinStringer(s, "")
	})
	fmt.Printf("%-12s %s\n", "Orbits:", strings.Join(orbits, ", "))
	fmt.Printf("%-12s %s\n", "Full Orbits:", strings.Join(result.FullOrbits, ", "))
}

func runGenerate(_ *cobra.Command, _ []string) {
	siteswapService := service.NewSiteswapService()
	result, err := siteswapService.GeneratePatterns(service.GenerateParams{
		Props:          props,
		Period:         period,
		Height:         heightRange,
		ExcludeHeights: exclude,
		Filters:        filter,
		DisableEntries: !showEntry,
	})
	if err != nil {
		log.Fatalf("Error: %v", err)
	}

	if len(result.Siteswaps) == 0 {
		fmt.Println("No siteswaps found with the given parameters.")
		return
	}

	for _, s := range result.Siteswaps {
		if s.Entry != "" {
			fmt.Printf("(%s)%s\n", s.Entry, s.Siteswap)
		} else {
			fmt.Println(s.Siteswap)
		}
	}

	if len(result.Siteswaps) > 0 {
		fmt.Fprintf(os.Stderr, "Found %d siteswaps\n", result.Count)
	}
}

func runTransition(_ *cobra.Command, args []string) {
	if len(args) == 0 {
		// read patterns from stdin
		scanner := bufio.NewScanner(os.Stdin)
		var lines []string
		for scanner.Scan() {
			if t := strings.TrimSpace(scanner.Text()); t != "" {
				lines = append(lines, t)
			}
		}
		args = lines
	}
	if len(args) == 0 {
		fmt.Println("No input patterns provided.")
		return
	}
	siteswaps := []*siteswap.VanillaSiteswap{}
	byStartState := make(map[siteswap.VanillaState][]*siteswap.VanillaSiteswap)
	for i, pattern := range args {
		fmt.Println("Processing pattern:", pattern)
		ss, err := siteswap.New(pattern)
		if err != nil {
			fmt.Printf("Invalid input: %v\n", err)
			continue
		}
		if vss, ok := ss.(*siteswap.VanillaSiteswap); ok {
			siteswaps = append(siteswaps, vss)
			startState := vss.VStates()[0]
			byStartState[startState] = append(byStartState[startState], vss)
		} else {
			fmt.Printf("Only vanilla siteswap are supported, got %s", pattern)
			return
		}
		if i > 1 {
			if ss.Props() != siteswaps[0].Props() {
				fmt.Println("All patterns must have the same number of props.")
				return
			}
		}
	}
	startingStates := siteswap.SortedKeys(byStartState)
	for _, k := range startingStates {
		startState := k
		sss := byStartState[startState]
		fmt.Printf("Start State: %s\n", startState)
		for _, ss := range sss {
			fmt.Printf("  Pattern: %s\n", ss.String())
		}
		joined := siteswap.JoinStringer(sss, "")
		fmt.Println("  Joined Pattern:", joined)
	}
	fmt.Println("the states we have to cover are: ", startingStates)
}

func runGraph(_ *cobra.Command, args []string) {
	sss := service.NewSiteswapService()
	var result string
	var err error
	if len(args) > 0 {
		// if a pattern is given, we generate the graph for that pattern only
		pattern := args[0]
		result, err = sss.MakeGraphForPattern(pattern, compressEdges)
	} else {
		result, err = sss.MakeGraph(props, maxHeight)
	}
	if err != nil {
		log.Fatalf("Error: %v", err)
	}
	fmt.Print(result)
}

func main() {
	if err := rootCmd.Execute(); err != nil {
		fmt.Println(err)
		os.Exit(1)
	}
}
