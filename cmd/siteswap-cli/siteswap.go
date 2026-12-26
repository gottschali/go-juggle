package main

import (
	"bufio"
	"errors"
	"fmt"
	"strings"

	"github.com/spf13/cobra"

	"github.com/gottschali/go-juggle/internal/siteswapsvc"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// siteswapCommands are the commands over the siteswap library, which need
// no server: each mirrors the API's siteswap operations of its annotation.
func siteswapCommands() []*cobra.Command {
	states := &cobra.Command{
		Use:   "states",
		Short: "State enumeration and graph generation.",
	}
	states.AddCommand(newGraphCmd())
	return []*cobra.Command{
		newDiagramCmd(), newInfoCmd(), newLadderCmd(), newGenerateCmd(), newTransitionCmd(),
		states, newRetimeCmd(), newSlideCmd(), newSprungCmd(), newDesprungCmd(), newPrechacCmd(), newEdgeCoverCmd(),
		newRearrangeCmd(),
	}
}

var sss = siteswapsvc.NewSiteswapService()

// kindTransition is the kind of a stretch of a walk between two patterns.
const kindTransition = "transition"

func newDiagramCmd() *cobra.Command {
	var props, height string
	var asJSON bool
	cmd := &cobra.Command{
		Use:   "diagram",
		Short: "Generate a text based siteswap state table.",
		Long: `Generate a text based siteswap state table for given number of props and max height.
	The top left is the gorund state. You can transition by picking any number in a column,
	and then following the arrows on the row until you reach a . on the diagonal.
	This can be repeated, by picking another number in the column of the new state.
	If you reach your starting state again, and have completed a full cycle, you have found a valid siteswap pattern :)`,
		Args:        cobra.NoArgs,
		Annotations: mirrors("", "get-diagram"),
		RunE: func(cmd *cobra.Command, _ []string) error {
			result, err := sss.MakeDiagram(siteswapsvc.DiagramParams{Props: props, Height: height})
			if err != nil {
				return err
			}
			if asJSON {
				return printJSON(cmd.OutOrStdout(), result)
			}
			stderr(cmd).Printf("Generated diagram with props=%d, height=%d\n", result.Props, result.Height)
			o := stdout(cmd)
			o.Print(result.Diagram)
			return o.err
		},
	}
	cmd.Flags().StringVarP(&props, "props", "n", "3", "Number of props (balls)")
	cmd.Flags().StringVarP(&height, "height", "H", "5", "Maximum throw height, e.g., 5 or a")
	addJSONFlag(cmd, &asJSON)
	return cmd
}

func newInfoCmd() *cobra.Command {
	var asJSON bool
	cmd := &cobra.Command{
		Use:   "info pattern",
		Short: "Get detailed information about a specific siteswap pattern.",
		Long: `Get detailed information about a specific siteswap pattern.
Examples:
  siteswap-cli info 531
  siteswap-cli info 97531
  siteswap-cli info "(4,2x)*"`,
		Args:        cobra.ExactArgs(1),
		Annotations: mirrors("", "get-siteswap-info"),
		RunE: func(cmd *cobra.Command, args []string) error {
			result := sss.GetSiteswapInfo(args[0])
			if asJSON {
				return printJSON(cmd.OutOrStdout(), result)
			}
			return printInfo(stdout(cmd), result)
		},
	}
	addJSONFlag(cmd, &asJSON)
	return cmd
}

func printInfo(o *printer, result *siteswap.Siteswap) error {
	line := func(label, format string, a ...any) {
		o.Printf("%-12s "+format+"\n", append([]any{label}, a...)...)
	}
	line("Pattern:", "%s", result.Notation)
	if !result.Valid {
		line("Valid:", "No")
		line("Error:", "%s", result.Error)
		return o.err
	}

	line("Valid:", "Yes")
	if result.Name != "" {
		line("Name:", "%s", result.Name)
	}
	line("Props:", "%d", result.Props)
	line("Period:", "%d", result.Period)
	line("Max Height:", "%d", result.MaxHeight)
	line("Prime:", "%t", result.IsPrime)
	line("Excited:", "%t", result.IsExcited)
	line("Scramblable:", "%t", result.IsScramblable)
	line("Jugglers:", "%d", result.Jugglers)
	o.Printf("%-12s\n", "States:")
	for i, state := range result.States {
		o.Printf("  %2d: %s\n", i, state)
	}
	if result.Polyrhythm != nil {
		line("Polyrhythm:", "%s, in sync notation %s", result.Polyrhythm, result.SyncNotation)
	}
	if result.PolyrhythmNotation != "" {
		line("Polyrhythm:", "%s", result.PolyrhythmNotation)
	}
	if result.Normalized != "" {
		line("Normalized:", "%s", result.Normalized)
	}
	if len(result.Entry) > 0 {
		line("Entry:", "%s", result.Entry)
	}
	if len(result.Exit) > 0 {
		line("Exit:", "%s", result.Exit)
	}
	start := "Start:"
	if result.IsExcited {
		start = "Or start:"
	}
	for _, s := range result.DirectStarts {
		line(start, "%s with %d in the right hand, %d in the left", s.Notation, s.Hands[0], s.Hands[1])
	}
	line("Composition:", "%s", strings.Join(result.Composition, ", "))
	line("Site orbits:", "%s", strings.Join(result.SiteOrbits, ", "))
	line("Span:", "%d", result.Span)
	line("Full period:", "%d", result.FullPeriod)
	line("Multiplex:", "%d", result.Multiplex)
	if result.Inverse != "" {
		line("Inverse:", "%s", result.Inverse)
	}
	if result.Dual != "" {
		line("Dual:", "%s", result.Dual)
	}
	return o.err
}

func newLadderCmd() *cobra.Command {
	var hands, beats int
	var repeat, color string
	var asJSON bool
	cmd := &cobra.Command{
		Use:   "ladder pattern",
		Short: "Draw a siteswap as a ladder diagram, with the path of every prop.",
		Long: `Draw a siteswap as a ladder diagram: the hands as rows, the beats along them,
and every throw as an arc or a slanted line, coloured by the orbit, prop or
height. With --hands 1 all throws are arcs over a single axis.

--repeat says how long to draw: "period" (default), "full" for the full
period, after which every prop is back in its hand, or a number of periods.
--beats draws that many beats instead.
A ○ is where a throw lands after the last beat drawn.

--json prints every throw of every prop instead of the drawing.

Examples:
  siteswap-cli ladder 531
  siteswap-cli ladder 741 --repeat full --color prop
  siteswap-cli ladder 441 --hands 1 --repeat 3
  siteswap-cli ladder "(4,2x)(2x,4)"`,
		Args:        cobra.ExactArgs(1),
		Annotations: mirrors("", "get-ladder-text", "get-ladder"),
		RunE: func(cmd *cobra.Command, args []string) error {
			l, err := sss.MakeLadder(args[0], repeat, beats)
			if err != nil {
				return err
			}
			if asJSON {
				return printJSON(cmd.OutOrStdout(), l)
			}
			if !colorWanted(cmd.OutOrStdout()) {
				color = string(siteswap.ColorNone)
			}
			text, err := sss.MakeLadderText(args[0], repeat, beats, hands, color)
			if err != nil {
				return fmt.Errorf("--%w", err)
			}
			o := stdout(cmd)
			o.Printf("%s: props %d, site orbits %d, span %d, full period %d\n\n",
				l.Notation, l.Props, l.Orbits, l.Span, l.FullPeriod)
			o.Print(text)
			return o.err
		},
	}
	cmd.Flags().IntVar(&hands, "hands", 2,
		"Rows per juggler: 1 draws one axis with arcs, 2 a ladder with a row for each hand")
	cmd.Flags().StringVar(&repeat, "repeat", "period",
		"How long to draw: period, span, full (the full period), or a number of periods")
	cmd.Flags().IntVar(&beats, "beats", 0, "Draw this many beats instead of --repeat")
	cmd.Flags().StringVar(&color, "color", "orbit",
		"What to colour the throws by: orbit, prop, height or none (colours need a terminal, or CLICOLOR_FORCE=1)")
	addJSONFlag(cmd, &asJSON)
	return cmd
}

func newGenerateCmd() *cobra.Command {
	var props, height, period, multiplex, start, filter, sorters, exclude, must, syncMode, rhythm, passing string
	var limit int
	var showEntry, stream, random, asJSON bool
	cmd := &cobra.Command{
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

Passing interface (--passing-interface):
  Juggled four handed, two jugglers throw in turn: odd throws are passes,
  even ones selfs. The interface says, a symbol per beat of one juggler,
  whether the prop arriving there is a pass (p) or a self (s); ? leaves the
  beat open. Patterns sharing an interface are compatible. It fixes the
  period, which must be odd.

Examples:
  generate -n 3 -p 4 -h -5                   # 3 props, period 4, heights up to 5
  generate -n 3 -p 3-5                  # 3 props, periods 3-5
  generate -n 3 -h -7 -exclude 1,2      # 3 props, heights 0,3,4,5,6,7 (excludes 1 and 2)
  generate -n 3 -H -7 --must 7          # 3 props, every pattern has a 7
  generate -n 10 -h b-                  # 10 props, heights 11 and up
  generate --filter prime=only           # Only prime patterns
  generate --filter excited=exclude      # Only ground patterns (exclude excited)
  generate --filter single_orbit=only    # Only single-orbit (monorb) patterns
  generate --filter repeated=exclude     # Leave out repeats like 531531
  generate --filter prime=only,excited=exclude  # Prime ground patterns
  generate -n 3 -p 1-2 -H -4 --sync     # 3 prop sync patterns of up to 2 pairs
  generate -n 3 -p 1-2 -H -4 --sync=include  # vanilla and sync patterns
  generate -n 4 -p 1 -H -6 --rhythm 3:2      # 4 ball 3:2 polyrhythms of one cycle
  generate -n 7 -H 2-9 --passing-interface pss  # 7 club patterns compatible with the 3-count
  generate -n 7 -H 2-a --passing-interface p?s?s  # period 5, open beats
  generate -n 5 -p 3-5 -H -9 --random   # one random pattern of those`,
		Args:        cobra.NoArgs,
		Annotations: mirrors("exclude_heights=exclude,must_heights=must,sorters=sort", "generate-siteswaps"),
		RunE: func(cmd *cobra.Command, _ []string) error {
			filters := filter
			if syncMode != "" {
				if strings.Contains(filters, "sync=") {
					return errors.New("give sync either with --sync or in --filter, not both")
				}
				filters = strings.TrimPrefix(filters+",sync="+syncMode, ",")
			}
			if stream && asJSON {
				return errors.New("--stream and --json do not go together")
			}
			if stream && random {
				return errors.New("--stream and --random do not go together: the pick needs the whole search")
			}
			// The interface fixes the period, unless one is asked for.
			if passing != "" && !cmd.Flags().Changed("period") {
				period = ""
			}
			params := siteswapsvc.GenerateParams{
				Props:            props,
				Period:           period,
				PassingInterface: passing,
				Height:           height,
				Multiplex:        multiplex,
				StartState:       start,
				ExcludeHeights:   exclude,
				MustHeights:      must,
				Filters:          filters,
				Sorters:          sorters,
				Rhythm:           rhythm,
				DisableEntries:   !showEntry,
				Limit:            limit,
				Random:           random,
			}
			o := stdout(cmd)

			var result *siteswapsvc.GenerateResult
			var err error
			if stream {
				// Long searches otherwise print nothing until they finish; --stream
				// trades the sorted order for patterns appearing as they are found,
				// which also makes the output pipeable into head.
				result, err = sss.GeneratePatternsStream(params, func(batch []*siteswap.Siteswap) bool {
					for _, s := range batch {
						printGenerated(o, s)
					}
					return true
				})
			} else {
				result, err = sss.GeneratePatterns(params)
			}
			if err != nil {
				return err
			}
			if asJSON {
				return printJSON(o.w, result)
			}

			if result.Count == 0 {
				o.Println("No siteswaps found with the given parameters.")
				if result.Reason != "" {
					o.Println(result.Reason)
				}
				return o.err
			}
			for _, s := range result.Siteswaps {
				printGenerated(o, s)
			}
			stderr(cmd).Printf("Found %d siteswaps\n", result.Count)
			if result.Truncated {
				stderr(cmd).Printf("Stopped at the limit of %d; raise --limit for more\n", limit)
			}
			return o.err
		},
	}
	f := cmd.Flags()
	f.StringVarP(&props, "props", "n", "3", "Number of props (balls)")
	f.StringVarP(&height, "height", "H", "-5",
		"Maximum throw height (single: 7, range: 3-7, -7: 0-7, 7-: 7-∞)")
	f.StringVarP(&period, "period", "p", "-3",
		"Period of the siteswap (single: 5, range: 3-5, -5: 1-5, 5-: 5-∞)")
	f.StringVarP(&multiplex, "multiplex", "m", "1",
		"Multiplexing number (maximum capacity of throws, e.g., 2 to allow for [33], 3 for [321] or 1 for standard patterns)")
	f.StringVar(&start, "start", "",
		"start state, e.g., 21 for 2 balls in hand 0, 1 ball in hand 1")
	f.StringVarP(&filter, "filter", "f", "", "Filter patterns: criteria1=type1,criteria2=type2")
	f.StringVarP(&sorters, "sort", "s", "", "Sort patterns: criteria1=direction1,criteria2=direction2")
	f.StringVarP(&exclude, "exclude", "e", "", "Exclude specific heights (comma-separated): 1,2,a,b")
	f.StringVar(&must, "must", "",
		"Heights every pattern must have (comma-separated, a repeat asks for that many): 5,7")
	f.BoolVar(&showEntry, "entry", false, "Show a minimal entry throw for the siteswap, e.g., 561 -> (5)561")
	f.IntVarP(&limit, "limit", "l", 0, "Stop after this many siteswaps (0 for no limit)")
	f.BoolVar(&random, "random", false,
		"Print one random pattern that fits (--limit is ignored); drawn directly where it can be, so not always uniform")
	f.BoolVar(&stream, "stream", false, "Print siteswaps as they are found instead of sorted at the end")
	f.StringVar(&syncMode, "sync", "",
		"Sync patterns: include, exclude or only; --sync alone is only (short for --filter sync=only)")
	f.Lookup("sync").NoOptDefVal = string(siteswapsvc.FilterOnly)
	f.StringVar(&passing, "passing-interface", "",
		"Keep the patterns compatible with this four-handed passing interface: p pass, s self, ? either, like pss")
	f.StringVar(&rhythm, "rhythm", "",
		"Generate the polyrhythms of this rhythm, like 3:2; the period counts cycles")
	addJSONFlag(cmd, &asJSON)
	return cmd
}

func printGenerated(o *printer, s *siteswap.Siteswap) {
	if len(s.Entry) > 0 {
		o.Printf("(%s)", s.Entry)
	}
	o.Println(s.Notation)
}

func newRetimeCmd() *cobra.Command {
	var rhythm string
	var asJSON bool
	cmd := &cobra.Command{
		Use:   "retime pattern --rhythm 4:3",
		Short: "Move a pattern onto the beats of a rhythm, as a polyrhythm.",
		Long: `Move a pattern's throws, each hand's in order and its 0s dropped, onto the
beats of a rhythm, and print every polyrhythm that makes.

Examples:
  retime "(6x,2x)(4,6x)(4x,0)(6,4)" --rhythm 4:3
  retime "(8,c)(0,0)(8,0)(0,c)(8,0)(0,0)" --rhythm 3:2`,
		Args:        cobra.ExactArgs(1),
		Annotations: mirrors("", "retime-siteswap"),
		RunE: func(cmd *cobra.Command, args []string) error {
			res, err := sss.Retime(args[0], rhythm)
			return printTransformed(cmd, res, err, asJSON)
		},
	}
	cmd.Flags().StringVar(&rhythm, "rhythm", "3:2", "The rhythm, faster hand first")
	addJSONFlag(cmd, &asJSON)
	return cmd
}

func newSlideCmd() *cobra.Command {
	var asJSON bool
	cmd := &cobra.Command{
		Use:   "slide pattern",
		Short: "Move one hand of a pattern a beat, between async and sync.",
		Long: `Move one hand of a pattern a beat: an async pattern becomes sync, from
either of its starts, and a sync pattern async, either hand moved.

Examples:
  slide 51        # (4x,2x)
  slide "(4,2x)*" # 4413`,
		Args:        cobra.ExactArgs(1),
		Annotations: mirrors("", "slide-siteswap"),
		RunE: func(cmd *cobra.Command, args []string) error {
			res, err := sss.Slide(args[0])
			return printTransformed(cmd, res, err, asJSON)
		},
	}
	addJSONFlag(cmd, &asJSON)
	return cmd
}

func newSprungCmd() *cobra.Command {
	var filler int
	var asJSON bool
	cmd := &cobra.Command{
		Use:   "sprung pattern [--filler 2]",
		Short: "Make the sprung version of an async pattern.",
		Long: `Make the sync pattern that is the async one done with a short dwell time,
while another prop is thrown back and forth along the bottom. The filler is
that prop's throw: 2 (2x) by default, or 4, 6 (6x), ... for the pattern
done at the same time as a taller one.

Examples:
  sprung 423             # (8,2x)(2x,4)(6x,2x)*
  sprung 423 --filler 4  # (8,4)(4,4)(6x,4)*`,
		Args:        cobra.ExactArgs(1),
		Annotations: mirrors("", "sprung-siteswap"),
		RunE: func(cmd *cobra.Command, args []string) error {
			res, err := sss.Sprung(args[0], filler)
			return printTransformed(cmd, res, err, asJSON)
		},
	}
	cmd.Flags().IntVar(&filler, "filler", 2, "The extra prop's throw: even, crossing when half of it is odd")
	addJSONFlag(cmd, &asJSON)
	return cmd
}

func newDesprungCmd() *cobra.Command {
	var filler int
	var asJSON bool
	cmd := &cobra.Command{
		Use:   "desprung pattern [--filler 2]",
		Short: "Make the async pattern a sprung one was made from.",
		Long: `The inverse of sprung: the async pattern a sprung sync one is a version of.

Examples:
  desprung "(8,2x)(2x,4)(6x,2x)*"     # 423
  desprung "(8,4)(4,4)(6x,4)*" --filler 4`,
		Args:        cobra.ExactArgs(1),
		Annotations: mirrors("", "desprung-siteswap"),
		RunE: func(cmd *cobra.Command, args []string) error {
			res, err := sss.Desprung(args[0], filler)
			return printTransformed(cmd, res, err, asJSON)
		},
	}
	cmd.Flags().IntVar(&filler, "filler", 2, "The extra prop's throw, as sprung says")
	addJSONFlag(cmd, &asJSON)
	return cmd
}

func newPrechacCmd() *cobra.Command {
	var asJSON bool
	var jugglers int
	cmd := &cobra.Command{
		Use:   "prechac pattern",
		Short: "Convert between a siteswap and Prechac notation.",
		Long: `Write a vanilla siteswap, juggled by several jugglers throwing in turn,
in Prechac notation: one juggler's throws, in their own beats, p marking a
pass. Or read a Prechac pattern, also as PrechacThis writes it, as a siteswap.

Examples:
  prechac 966                        # 4.5p 3 3
  prechac 75 --jugglers 3            # 3: 2¹⁄₃p2 1²⁄₃p1
  prechac "4p 3"                     # <4p3|34p>
  prechac "[p(4.5,1,7),p(3,0,3),p(3,0,3)]"  # 966`,
		Args:        cobra.ExactArgs(1),
		Annotations: mirrors("", "prechac-siteswap"),
		RunE: func(cmd *cobra.Command, args []string) error {
			res, err := sss.Prechac(args[0], jugglers)
			if err != nil {
				return err
			}
			if asJSON {
				return printJSON(cmd.OutOrStdout(), res)
			}
			o := stdout(cmd)
			o.Printf("%-10s %s\n", "Prechac:", res.Prechac)
			if len(res.Words) > 0 {
				o.Printf("%-10s %s\n", "Throws:", strings.Join(res.Words, ", "))
			}
			if res.Siteswap != nil {
				o.Printf("%-10s %s\n", "Siteswap:", res.Siteswap.Notation)
			} else {
				o.Printf("%-10s %s\n", "Siteswap:", "none, its jugglers throw a fraction of a beat apart")
			}
			o.Printf("%-10s %d\n", "Jugglers:", res.Jugglers)
			o.Printf("%-10s %d\n", "Props:", res.Props)
			return o.err
		},
	}
	cmd.Flags().IntVarP(&jugglers, "jugglers", "j", 2, "How many jugglers share the pattern")
	addJSONFlag(cmd, &asJSON)
	return cmd
}

// printTransformed prints the patterns a transformation made, one a line.
func printTransformed(cmd *cobra.Command, res *siteswapsvc.TransformResult, err error, asJSON bool) error {
	if err != nil {
		return err
	}
	if asJSON {
		return printJSON(cmd.OutOrStdout(), res)
	}
	o := stdout(cmd)
	for _, s := range res.Siteswaps {
		o.Println(s.Notation)
	}
	return o.err
}

func newTransitionCmd() *cobra.Command {
	var oneWay, asJSON bool
	cmd := &cobra.Command{
		Use:   "transition pattern [...]",
		Short: "Find the throws needed to transition between patterns.",
		Long: `Find a shortest siteswap that juggles each of the given patterns once, in
whichever order and from whichever of their states take the fewest throws
between them. It is not unique: there are many solutions in general. With
--one-way it goes from the first pattern to the last instead of coming back.

With no patterns given, they are read from stdin, one a line.`,
		Args:        cobra.ArbitraryArgs,
		Annotations: mirrors("patterns=args", "get-transition"),
		RunE: func(cmd *cobra.Command, args []string) error {
			if len(args) == 0 {
				scanner := bufio.NewScanner(cmd.InOrStdin())
				for scanner.Scan() {
					if t := strings.TrimSpace(scanner.Text()); t != "" {
						args = append(args, t)
					}
				}
				if err := scanner.Err(); err != nil {
					return fmt.Errorf("failed to read all patterns: %w", err)
				}
			}
			if len(args) == 0 {
				return errors.New("no input patterns provided")
			}
			t, err := sss.Transition(args, oneWay)
			if err != nil {
				return err
			}
			if asJSON {
				return printJSON(cmd.OutOrStdout(), t)
			}
			o := stdout(cmd)
			transitionThrows := 0
			for _, part := range t.Parts {
				kind := "Pattern"
				if part.Kind == kindTransition {
					kind = "Transition"
					transitionThrows += part.End - part.Start
				}
				o.Printf("%s at state %s: %s\n", kind, t.Walk[part.Start], part.Notation)
			}
			o.Println("Number of input patterns: ", len(args))
			o.Println("Transition throws: ", transitionThrows)
			o.Println("Total Length: ", len(t.Throws))
			o.Println("Final Pattern: ", strings.Join(t.Throws, ""))
			return o.err
		},
	}
	cmd.Flags().BoolVar(&oneWay, "one-way", false, "Go from the first pattern to the last instead of coming back")
	addJSONFlag(cmd, &asJSON)
	return cmd
}

func newGraphCmd() *cobra.Command {
	var props, height, multiplex string
	var compress, sync, asJSON bool
	cmd := &cobra.Command{
		Use:   "graph [pattern]",
		Short: "Print the state graph, or a pattern's, as DOT.",
		Long: `Print the state graph of the given props and height, or of one pattern, as
graphviz DOT; pipe it into dot -Tsvg to draw it. --sync gives the graph of
solo sync patterns.

Examples:
  siteswap-cli states graph -n 3 -H 5 | dot -Tsvg -o graph.svg
  siteswap-cli states graph 741
  siteswap-cli states graph -n 2 -H 4 --sync`,
		Args:        cobra.MaximumNArgs(1),
		Annotations: mirrors("pattern=args", "get-state-graph", "get-pattern-state-graph"),
		RunE: func(cmd *cobra.Command, args []string) error {
			if len(args) > 0 && sync {
				return errors.New("--sync is for the full graph, not a pattern's")
			}
			o := stdout(cmd)
			if asJSON {
				var res *siteswap.GraphJSON
				var err error
				switch {
				case len(args) > 0:
					res, err = sss.MakeGraphForPatternJSON(args[0], compress)
				case sync:
					res, err = sss.MakeSyncGraphJSON(props, height)
				default:
					res, err = sss.MakeGraphJSON(props, height, multiplex)
				}
				if err != nil {
					return err
				}
				return printJSON(o.w, res)
			}
			var res string
			var err error
			switch {
			case len(args) > 0:
				res, err = sss.MakeGraphForPattern(args[0], compress)
			case sync:
				res, err = sss.MakeSyncGraph(props, height)
			default:
				res, err = sss.MakeGraph(props, height, multiplex)
			}
			if err != nil {
				return err
			}
			o.Print(res)
			return o.err
		},
	}
	f := cmd.Flags()
	f.StringVarP(&props, "props", "n", "3", "Number of props (balls)")
	f.StringVarP(&height, "height", "H", "5", "Maximum throw height")
	f.BoolVar(&compress, "compress", false, "Merge parallel edges between the same pair of states")
	f.StringVarP(&multiplex, "multiplex", "m", "1",
		"Multiplexing number (maximum capacity of throws, e.g., 2 to allow for [33], 3 for [321] or 1 for standard patterns)")
	f.BoolVar(&sync, "sync", false,
		"The graph of solo sync patterns, whose throws are even and made by both hands at once; multiplex is ignored")
	addJSONFlag(cmd, &asJSON)
	return cmd
}

func newEdgeCoverCmd() *cobra.Command {
	var p siteswapsvc.EdgeCoverParams
	var showStates, asJSON bool
	cmd := &cobra.Command{
		Use:   "edge-cover",
		Short: "Find a shortest walk through every transition of the state graph.",
		Long: `Find a shortest walk through the state graph that takes every transition
(edge) at least once: the directed Chinese Postman Problem.

By default the walk is closed and starts at the ground state, so its throws
form a siteswap that performs every transition. With --open it may start and
end anywhere, which can save throws. A walk that repeats no transition is
Eulerian; most state graphs have none, and the walk then repeats the fewest
transitions possible.`,
		Args:        cobra.NoArgs,
		Annotations: mirrors("", "get-edge-cover"),
		RunE: func(cmd *cobra.Command, _ []string) error {
			cover, err := sss.EdgeCover(p)
			if err != nil {
				return err
			}
			o := stdout(cmd)
			if asJSON {
				return printJSON(o.w, cover)
			}
			kind := "Closed"
			if !cover.Closed {
				kind = "Open"
			}
			eulerian := ""
			if cover.Repeated == 0 {
				eulerian = " (Eulerian)"
			}
			stderr(cmd).Printf("%d transitions\n", len(cover.Throws)-cover.Repeated)
			stderr(cmd).Printf("%s walk from %s to %s: %d throws, %d repeated%s\n",
				kind, cover.Walk[0], cover.Walk[len(cover.Walk)-1], len(cover.Throws), cover.Repeated, eulerian)
			if showStates {
				o.Println(strings.Join(cover.Walk, " -> "))
			}
			o.Println(strings.Join(cover.Throws, ""))
			return o.err
		},
	}
	f := cmd.Flags()
	f.StringVarP(&p.Props, "props", "n", "3", "Number of props (balls)")
	f.StringVarP(&p.Height, "height", "H", "5", "Maximum throw height, e.g., 5 or a")
	f.StringVarP(&p.Multiplex, "multiplex", "m", "1",
		"Multiplexing number (maximum capacity of throws, e.g., 2 to allow for [33], 3 for [321] or 1 for standard patterns)")
	f.StringVar(&p.Start, "start", "", "State a closed walk starts at (default the ground state)")
	f.BoolVar(&p.Open, "open", false, "Let the walk start and end in any state")
	f.BoolVar(&showStates, "states", false, "Also print the states the walk passes through")
	addJSONFlag(cmd, &asJSON)
	return cmd
}

func newRearrangeCmd() *cobra.Command {
	var asJSON bool
	cmd := &cobra.Command{
		Use:   "rearrange throws",
		Short: "Order throws with a whole average into a siteswap.",
		Long: `Order throws whose average is a whole number into a siteswap, as Marshall
Hall's theorem says is always possible. The permutation gives, for each beat,
the place in the input of the throw it takes.

Examples:
  rearrange 57391   # 97531, permutation 3 1 0 2 4
  rearrange 12      # fails: the average is 3/2`,
		Args:        cobra.ExactArgs(1),
		Annotations: mirrors("", "rearrange-siteswap"),
		RunE: func(cmd *cobra.Command, args []string) error {
			res, err := sss.Rearrange(args[0])
			if err != nil {
				return err
			}
			if asJSON {
				return printJSON(cmd.OutOrStdout(), res)
			}
			o := stdout(cmd)
			o.Printf("%-13s %s\n", "Siteswap:", res.Siteswap.Notation)
			o.Printf("%-13s %s\n", "Permutation:", strings.Trim(fmt.Sprint(res.Permutation), "[]"))
			return o.err
		},
	}
	addJSONFlag(cmd, &asJSON)
	return cmd
}
