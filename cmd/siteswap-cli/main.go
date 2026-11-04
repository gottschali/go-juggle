// CLI entry point for siteswap operations using the service layer
package main

import (
	"bufio"
	"context"
	"fmt"
	"log"
	"maps"
	"os"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/spf13/cobra"

	"github.com/gottschali/go-juggle/internal/siteswapsvc"
	"github.com/gottschali/go-juggle/pkg/graph"
	"github.com/gottschali/go-juggle/pkg/prelude"
	"github.com/gottschali/go-juggle/pkg/siteswap"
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

var ladderCmd = &cobra.Command{
	Use:   "ladder pattern",
	Short: "Draw a siteswap as a ladder diagram, with the path of every prop.",
	Long: `Draw a siteswap as a ladder diagram: the hands as rows, the beats along them,
and every throw as an arc or a slanted line, coloured by the orbit, prop or
height. With --hands 1 all throws are arcs over a single axis.

--repeat says how long to draw: "period" (default), "full" for the full
period, after which every prop is back in its hand, or a number of periods.
A ○ is where a throw lands after the last beat drawn.

Examples:
  siteswap-cli ladder 531
  siteswap-cli ladder 741 --repeat full --color prop
  siteswap-cli ladder 441 --hands 1 --repeat 3
  siteswap-cli ladder "(4,2x)(2x,4)"`,
	Args: cobra.ExactArgs(1),
	Run:  runLadder,
}

var generateCmd = &cobra.Command{
	Use:   "generate",
	Short: "Generate vanilla or sync siteswap patterns.",
	Long: `Generate vanilla siteswap patterns, and sync ones with --sync (or --filter sync=only/include).
Filter options:
  --filter format: criteria1=type1,criteria2=type2
  
  Available criteria:
    prime        - Filter by prime/composite property
    excited      - Filter by excited/ground property
    single_orbit - Filter by single-orbit (monorb) property
    repeated     - Filter by being a shorter pattern repeated
    sync         - Filter by being a sync pattern, like (4x,2x); unlike
                   the others excluded unless named

  Available types:
    include  - Include all patterns (default if not specified)
    exclude  - Exclude matching patterns
    only     - Include only matching patterns

Sorting options:
  --sort format: criteria1=direction1,criteria2=direction2

  Direction can be "asc" (ascending, the default) or "desc" (descending).
  
  Available criteria:
	props    - Number of props (balls)
	period   - Period of the pattern
	height   - Maximum height of throws
	excited  - Excited before ground patterns
	prime    - Prime before composite patterns
	notation - Lexicographical order of the notation
    
  Definitions:
    Prime patterns visit each state only once (no loops in state graph).
    Composite patterns visit some states multiple times.
    
    Excited patterns don't visit the ground state.
    Ground patterns visit the ground state during execution.

    Single-orbit (monorb) patterns have all beats on one orbit
    (their landing permutation is a single cycle).

    Repeated patterns are a shorter one juggled over and over,
    like 531531 or 33.

    Sync patterns throw with both hands at once. Their period is
    counted in pairs: (4x,2x) has period 1.

Examples:
  generate -n 3 -p 4 -h -5                   # 3 props, period 4, heights up to 5
  generate -n 3 -p 3-5                  # 3 props, periods 3-5
  generate -n 3 -h -7 -exclude 1,2      # 3 props, heights 0,3,4,5,6,7 (excludes 1 and 2)
  generate -n 10 -h b-                  # 10 props, heights 11 and up
  generate --filter prime=only           # Only prime patterns
  generate --filter excited=exclude      # Only ground patterns (exclude excited)
  generate --filter single_orbit=only    # Only single-orbit (monorb) patterns
  generate --filter repeated=exclude     # Leave out repeats like 531531
  generate --filter prime=only,excited=exclude  # Prime ground patterns
  generate -n 3 -p 1-2 -H -4 --sync     # 3 prop sync patterns of up to 2 pairs
  generate -n 3 -p 1-2 -H -4 --sync=include  # vanilla and sync patterns
  generate -n 4 -p 1 -H -6 --rhythm 3:2      # 4 ball 3:2 polyrhythms of one cycle`,
	Run: runGenerate,
}

var retimeCmd = &cobra.Command{
	Use:   "retime pattern --rhythm 4:3",
	Short: "Move a pattern onto the beats of a rhythm, as a polyrhythm.",
	Long: `Move a pattern's throws, each hand's in order and its 0s dropped, onto the
beats of a rhythm, and print every polyrhythm that makes.

Examples:
  retime "(6x,2x)(4,6x)(4x,0)(6,4)" --rhythm 4:3
  retime "(8,c)(0,0)(8,0)(0,c)(8,0)(0,0)" --rhythm 3:2`,
	Args: cobra.ExactArgs(1),
	Run: func(_ *cobra.Command, args []string) {
		res, err := siteswapsvc.NewSiteswapService().Retime(args[0], retimeRhythm)
		printTransformed(res, err)
	},
}

var slideCmd = &cobra.Command{
	Use:   "slide pattern",
	Short: "Move one hand of a pattern a beat, between async and sync.",
	Long: `Move one hand of a pattern a beat: an async pattern becomes sync, from
either of its starts, and a sync pattern async, either hand moved.

Examples:
  slide 51        # (4x,2x)
  slide "(4,2x)*" # 4413`,
	Args: cobra.ExactArgs(1),
	Run: func(_ *cobra.Command, args []string) {
		res, err := siteswapsvc.NewSiteswapService().Slide(args[0])
		printTransformed(res, err)
	},
}

// printTransformed prints the patterns a transformation made, one a line.
func printTransformed(res *siteswapsvc.TransformResult, err error) {
	if err != nil {
		fmt.Fprintln(os.Stderr, "Error:", err)
		os.Exit(1)
	}
	for _, s := range res.Siteswaps {
		fmt.Println(s.Notation)
	}
}

var transitionCmd = &cobra.Command{
	Use:   "transition pattern [...]",
	Short: "Find the throws needed to transition between patterns.",
	Long:  `Find the throws needed to transition between the given siteswap patterns.`,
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

var edgeCoverCmd = &cobra.Command{
	Use:   "edge-cover",
	Short: "Find a shortest walk through every transition of the state graph.",
	Long: `Find a shortest walk through the state graph that takes every transition
(edge) at least once: the directed Chinese Postman Problem.

By default the walk is closed and starts at the ground state, so its throws
form a siteswap that performs every transition. With --open it may start and
end anywhere, which can save throws. A walk that repeats no transition is
Eulerian; most state graphs have none, and the walk then repeats the fewest
transitions possible.`,
	Args: cobra.NoArgs,
	Run:  runEdgeCover,
}

var (
	coverOpen   bool
	coverStates bool
	props       string
	maxHeight   string
	heightRange string
	multiplex   string
	startState  string
	// endState      string
	period        string
	filter        string
	sort          string
	exclude       string
	limit         int
	stream        bool
	syncMode      string
	rhythm        string
	retimeRhythm  string
	ladderHands   int
	ladderRepeat  string
	ladderColor   string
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
	graphCmd.Flags().StringVarP(&multiplex, "multiplex", "m", "1",
		"Multiplexing number (maximum capacity of throws, e.g., 2 to allow for [33], 3 for [321] or 1 for standard patterns)")

	generateCmd.Flags().StringVarP(&props, "props", "n", "3",
		"Number of props (balls)")
	generateCmd.Flags().StringVarP(&heightRange, "height", "H", "-5",
		"Maximum throw height (single: 7, range: 3-7, -7: 0-7, 7-: 7-∞)")
	generateCmd.Flags().StringVarP(&period, "period", "p", "-3",
		"Period of the siteswap (single: 5, range: 3-5, -5: 1-5, 5-: 5-∞)")
	generateCmd.Flags().StringVarP(&multiplex, "multiplex", "m", "1",
		"Multiplexing number (maximum capacity of throws, e.g., 2 to allow for [33], 3 for [321] or 1 for standard patterns)")
	generateCmd.Flags().StringVar(&startState, "start", "",
		"start state, e.g., 21 for 2 balls in hand 0, 1 ball in hand 1")
	// When generating sequences (walks?) and not patterns (closed walks)
	// generateCmd.Flags().StringVar(&endState, "end", "",
	// 	"end state, e.g., 21 for 2 balls in hand 0, 1 ball in hand 1")
	generateCmd.Flags().StringVarP(&filter, "filter", "f", "",
		"Filter patterns: criteria1=type1,criteria2=type2")
	generateCmd.Flags().StringVarP(&sort, "sort", "s", "",
		"Sort patterns: criteria1=direction1,criteria2=direction2")
	generateCmd.Flags().StringVarP(&exclude, "exclude", "e", "",
		"Exclude specific heights (comma-separated): 1,2,a,b")
	generateCmd.Flags().BoolVar(&showEntry, "entry", false,
		"Show a minimal entry throw for the siteswap, e.g., 561 -> (5)561")
	generateCmd.Flags().IntVarP(&limit, "limit", "l", 0,
		"Stop after this many siteswaps (0 for no limit)")
	generateCmd.Flags().BoolVar(&stream, "stream", false,
		"Print siteswaps as they are found instead of sorted at the end")
	generateCmd.Flags().StringVar(&syncMode, "sync", "",
		"Sync patterns: include, exclude or only; --sync alone is only (short for --filter sync=only)")
	generateCmd.Flags().Lookup("sync").NoOptDefVal = string(siteswapsvc.FilterOnly)
	generateCmd.Flags().StringVar(&rhythm, "rhythm", "",
		"Generate the polyrhythms of this rhythm, like 3:2; the period counts cycles")

	ladderCmd.Flags().IntVar(&ladderHands, "hands", 2,
		"Rows per juggler: 1 draws one axis with arcs, 2 a ladder with a row for each hand")
	ladderCmd.Flags().StringVar(&ladderRepeat, "repeat", "period",
		"How long to draw: period, full (the full period), or a number of periods")
	ladderCmd.Flags().StringVar(&ladderColor, "color", "orbit",
		"What to colour the throws by: orbit, prop, height or none (colours need a terminal, or CLICOLOR_FORCE=1)")
	edgeCoverCmd.Flags().StringVarP(&props, "props", "n", "3",
		"Number of props (balls)")
	edgeCoverCmd.Flags().StringVarP(&maxHeight, "height", "H", "5",
		"Maximum throw height, e.g., 5 or a")
	edgeCoverCmd.Flags().StringVarP(&multiplex, "multiplex", "m", "1",
		"Multiplexing number (maximum capacity of throws, e.g., 2 to allow for [33], 3 for [321] or 1 for standard patterns)")
	edgeCoverCmd.Flags().StringVar(&startState, "start", "",
		"State a closed walk starts at (default the ground state)")
	edgeCoverCmd.Flags().BoolVar(&coverOpen, "open", false,
		"Let the walk start and end in any state")
	edgeCoverCmd.Flags().BoolVar(&coverStates, "states", false,
		"Also print the states the walk passes through")

	statesCmd.AddCommand(graphCmd)
	retimeCmd.Flags().StringVar(&retimeRhythm, "rhythm", "3:2", "The rhythm, faster hand first")
	rootCmd.AddCommand(diagramCmd, infoCmd, ladderCmd, generateCmd, transitionCmd, statesCmd, retimeCmd, slideCmd, edgeCoverCmd)
}

func runDiagram(_ *cobra.Command, _ []string) {
	sss := siteswapsvc.NewSiteswapService()
	result, err := sss.MakeDiagram(siteswapsvc.DiagramParams{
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
	siteswapService := siteswapsvc.NewSiteswapService()
	result := siteswapService.GetSiteswapInfo(pattern)

	fmt.Printf("%-12s %s\n", "Pattern:", result.Notation)
	if !result.Valid {
		fmt.Printf("%-12s No\n", "Valid:")
		fmt.Printf("%-12s %s\n", "Error:", result.Error)
		return
	}

	fmt.Printf("%-12s Yes\n", "Valid:")
	if result.Name != "" {
		fmt.Printf("%-12s %s\n", "Name:", result.Name)
	}
	fmt.Printf("%-12s %d\n", "Props:", result.Props)
	fmt.Printf("%-12s %d\n", "Period:", result.Period)
	fmt.Printf("%-12s %d\n", "Max Height:", result.MaxHeight)
	fmt.Printf("%-12s %t\n", "Prime:", result.IsPrime)
	fmt.Printf("%-12s %t\n", "Excited:", result.IsExcited)
	fmt.Printf("%-12s %t\n", "Scramblable:", result.IsScramblable)
	fmt.Printf("%-12s %d\n", "Jugglers:", result.Jugglers)
	fmt.Printf("%-12s\n", "States:")
	for i, state := range result.States {
		fmt.Printf("  %2d: %s\n", i, state)
	}
	if result.Polyrhythm != nil {
		fmt.Printf("%-12s %s, in sync notation %s\n", "Polyrhythm:", result.Polyrhythm, result.SyncNotation)
	}
	if result.PolyrhythmNotation != "" {
		fmt.Printf("%-12s %s\n", "Polyrhythm:", result.PolyrhythmNotation)
	}
	if result.Normalized != "" {
		fmt.Printf("%-12s %s\n", "Normalized:", result.Normalized)
	}
	if len(result.Entry) > 0 {
		fmt.Printf("%-12s %s\n", "Entry:", result.Entry)
	}
	if len(result.Exit) > 0 {
		fmt.Printf("%-12s %s\n", "Exit:", result.Exit)
	}
	fmt.Printf("%-12s %s\n", "Composition:", strings.Join(result.Composition, ", "))
	fmt.Printf("%-12s %s\n", "Site orbits:", strings.Join(result.SiteOrbits, ", "))
	fmt.Printf("%-12s %d\n", "Span:", result.Span)
	fmt.Printf("%-12s %d\n", "Full period:", result.FullPeriod)
	fmt.Printf("%-12s %d\n", "Multiplex:", result.Multiplex)
	if result.Inverse != "" {
		fmt.Printf("%-12s %s\n", "Inverse:", result.Inverse)
	}
}

func runLadder(_ *cobra.Command, args []string) {
	length, err := siteswap.ParseLadderLength(ladderRepeat, 0)
	if err != nil {
		log.Fatalf("Error: --%v", err)
	}
	style, err := siteswap.ParseLadderText(ladderHands, ladderColor)
	if err != nil {
		log.Fatalf("Error: --%v", err)
	}
	if !colorWanted() {
		style.Color = siteswap.ColorNone
	}
	l, err := siteswap.NewLadder(args[0], length)
	if err != nil {
		log.Fatalf("Error: %v", err)
	}
	fmt.Printf("%s: props %d, site orbits %d, span %d, full period %d\n\n",
		l.Notation, l.Props, l.Orbits, l.Span, l.FullPeriod)
	fmt.Print(l.Text(style))
}

// colorWanted is whether to colour the output: on a terminal, unless
// NO_COLOR asks otherwise, and into a pipe only if CLICOLOR_FORCE says so.
func colorWanted() bool {
	if os.Getenv("NO_COLOR") != "" {
		return false
	}
	if os.Getenv("CLICOLOR_FORCE") != "" {
		return true
	}
	info, err := os.Stdout.Stat()
	return err == nil && info.Mode()&os.ModeCharDevice != 0
}

func runGenerate(_ *cobra.Command, _ []string) {
	siteswapService := siteswapsvc.NewSiteswapService()
	filters := filter
	if syncMode != "" {
		if strings.Contains(filters, "sync=") {
			fmt.Fprintln(os.Stderr, "Error: give sync either with --sync or in --filter, not both")
			os.Exit(1)
		}
		filters = strings.TrimPrefix(filters+",sync="+syncMode, ",")
	}
	params := siteswapsvc.GenerateParams{
		Props:          props,
		Period:         period,
		Height:         heightRange,
		Multiplex:      multiplex,
		StartState:     startState,
		ExcludeHeights: exclude,
		Filters:        filters,
		Sorters:        sort,
		Rhythm:         rhythm,
		DisableEntries: !showEntry,
		Limit:          limit,
	}

	var result *siteswapsvc.GenerateResult
	var err error
	if stream {
		// Long searches otherwise print nothing until they finish; --stream
		// trades the sorted order for patterns appearing as they are found,
		// which also makes the output pipeable into head.
		result, err = siteswapService.GeneratePatternsStream(params, func(batch []*siteswap.Siteswap) bool {
			for _, s := range batch {
				printGenerated(s)
			}
			return true
		})
	} else {
		result, err = siteswapService.GeneratePatterns(params)
	}
	if err != nil {
		log.Fatalf("Error: %v", err)
	}

	if result.Count == 0 {
		fmt.Println("No siteswaps found with the given parameters.")
		return
	}

	for _, s := range result.Siteswaps {
		printGenerated(s)
	}

	fmt.Fprintf(os.Stderr, "Found %d siteswaps\n", result.Count)
	if result.Truncated {
		fmt.Fprintf(os.Stderr, "Stopped at the limit of %d; raise --limit for more\n", limit)
	}
}

func printGenerated(s *siteswap.Siteswap) {
	if len(s.Entry) > 0 {
		fmt.Printf("(%s)", s.Entry)
	}
	fmt.Println(s.Notation)
}

// find a shortest siteswap that contains all the given patterns as subsequences
// the patterns may not overlap and must appear exactly in the given order.
// it is not unique, there are many possible solutions in general.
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
		if err := scanner.Err(); err != nil {
			fmt.Println("Failed to read all patterns:", err)
		}
		args = lines
	}
	if len(args) == 0 {
		fmt.Println("No input patterns provided.")
		return
	}
	byStartState := make(map[string][]*siteswap.VanillaSiteswap)
	props := 0
	maxHeight := siteswap.Height(0)
	for i, pattern := range args {
		ss, err := siteswap.NewVanilla(pattern)
		if err != nil {
			fmt.Printf("Invalid input: %v\n", err)
			continue
		}
		startState := ss.States()[0].String()
		byStartState[startState] = append(byStartState[startState], ss)
		if i > 1 {
			if ss.Props() != props {
				fmt.Println("All patterns must have the same number of props.")
				return
			}
			if maxHeight < ss.Height() {
				maxHeight = ss.Height()
			}
		} else {
			props = ss.Props()
			maxHeight = ss.Height()
		}
	}
	startingStates := slices.Sorted(maps.Keys(byStartState))
	fmt.Println("the states we have to cover are: ", startingStates)
	g := siteswap.NewFullGraph(props, maxHeight, 1)
	fmt.Println("Generated graph with", len(g.Nodes()), "nodes")

	timeout := 120 * time.Second
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()

	type result struct {
		path []string
		err  error
	}
	resultCh := make(chan result, 1)
	done := make(chan struct{})

	go func() {
		defer close(done)
		path, err := g.ShortestCycleVisiting(startingStates)
		select {
		case resultCh <- result{path: path, err: err}:
		case <-ctx.Done():
			// Context cancelled, don't send result
			return
		}
	}()

	var path []string
	select {
	case res := <-resultCh:
		if res.err != nil {
			fmt.Printf("Error finding path: %v\n", res.err)
			return
		}
		path = res.path
		fmt.Println("Found cycle: ", strings.Join(path, " -> "))
	case <-ctx.Done():
		fmt.Printf("Timeout: could not find a path within %v\n", timeout)
		return
	}

	prev := path[0]
	var totalPattern strings.Builder
	printed := make(map[string]bool)
	for i, p := range path {
		if i > 0 {
			a, _ := siteswap.NewMultiplexState(prev)
			b, _ := siteswap.NewMultiplexState(p)
			h, ok := siteswap.Adjacent(a, b)
			if !ok {
				fmt.Printf("Unexpected error: no transition from %s to %s\n", prev, p)
				continue
			}
			fmt.Printf("Transition: %s\n", h)
			totalPattern.WriteString(prelude.JoinStringer(h, ""))
		}
		prev = p
		fmt.Println("At state: ", p)
		if !printed[p] {
			printed[p] = true
			sss, ok := byStartState[p]
			// for _, ss := range sss {
			// 	fmt.Printf("  Pattern: %s\n", ss.String())
			// }
			if !ok {
				continue
			}
			fmt.Println("  Joined Pattern:", prelude.JoinStringer(sss, "  "))
			joined := prelude.JoinStringer(sss, "")
			totalPattern.WriteString(joined)
		}
	}
	fmt.Println("Number of input patterns: ", len(args))
	fmt.Println("Transition throws: ", len(path)-1)
	fmt.Println("Total Length: ", len(totalPattern.String()))
	fmt.Println("Final Pattern: ", totalPattern.String())
}

func runGraph(_ *cobra.Command, args []string) {
	sss := siteswapsvc.NewSiteswapService()
	var result string
	var err error
	if len(args) > 0 {
		// if a pattern is given, we generate the graph for that pattern only
		pattern := args[0]
		result, err = sss.MakeGraphForPattern(pattern, compressEdges)
	} else {
		result, err = sss.MakeGraph(props, maxHeight, multiplex)
	}
	if err != nil {
		log.Fatalf("Error: %v", err)
	}
	fmt.Print(result)
}

func runEdgeCover(_ *cobra.Command, _ []string) {
	p, err := strconv.Atoi(props)
	if err != nil || p < 0 {
		log.Fatalf("Error: invalid props: %s", props)
	}
	h, err := siteswap.ParseHeight(maxHeight)
	if err != nil {
		log.Fatalf("Error: invalid height: %v", err)
	}
	m, err := strconv.Atoi(multiplex)
	if err != nil || m < 1 {
		log.Fatalf("Error: invalid multiplex: %s", multiplex)
	}
	g := siteswap.NewFullGraph(p, h, m)

	var cover graph.EdgeCover[string]
	if coverOpen {
		cover, err = g.ShortestOpenEdgeCover()
	} else {
		start := startState
		if start == "" {
			start = strings.Repeat("1", p)
		}
		cover, err = g.ShortestClosedEdgeCover(start)
	}
	if err != nil {
		log.Fatalf("Error: %v", err)
	}
	throws, err := siteswap.WalkThrows(cover.Walk)
	if err != nil {
		log.Fatalf("Error: %v", err)
	}

	kind := "Closed"
	if !cover.Closed {
		kind = "Open"
	}
	eulerian := ""
	if cover.Repeated() == 0 {
		eulerian = " (Eulerian)"
	}
	fmt.Fprintf(os.Stderr, "%d states, %d transitions\n", len(g.Nodes()), cover.Edges)
	fmt.Fprintf(os.Stderr, "%s walk from %s to %s: %d throws, %d repeated%s\n",
		kind, cover.Walk[0], cover.Walk[len(cover.Walk)-1], cover.Length(), cover.Repeated(), eulerian)
	if coverStates {
		fmt.Println(strings.Join(cover.Walk, " -> "))
	}
	fmt.Println(strings.Join(throws, ""))
}

func main() {
	if err := rootCmd.Execute(); err != nil {
		fmt.Println(err)
		os.Exit(1)
	}
}
