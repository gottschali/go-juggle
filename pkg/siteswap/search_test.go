package siteswap

import (
	"bufio"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/google/go-cmp/cmp"
)

// smallGraphs are (objects, max throw) pairs whose prime patterns are few
// enough to enumerate by brute force with the generator.
var smallGraphs = []struct {
	props     int
	maxHeight Height
	// maxPeriod caps the comparison, because brute forcing every siteswap of
	// the full period bound is far slower than searching the graph.
	maxPeriod int
}{
	{2, 3, 3},
	{2, 4, 4},
	{2, 5, 8},
	{3, 4, 4},
	{3, 5, 8},
	{3, 6, 8},
	{4, 6, 8},
	{4, 7, 7},
	{5, 7, 7},
}

// bruteForcePrimes enumerates the prime patterns with `props` objects, throws
// of at most `maxHeight` and period at most `maxPeriod` using the generator,
// which builds every siteswap and filters. It is the slow reference the graph
// search is checked against.
//
// Patterns are returned as canonical rotations, sorted, one per rotation class.
func bruteForcePrimes(t *testing.T, props int, maxHeight Height, maxPeriod int) []string {
	t.Helper()
	seen := make(map[string]struct{})
	for period := 1; period <= maxPeriod; period++ {
		all, err := NewGenerator(props, period, maxHeight).Generate()
		if err != nil {
			t.Fatalf("Generate(%d, %d, %d): %v", props, period, maxHeight, err)
		}
		for _, ss := range all {
			if err := ss.Validate(); err != nil {
				t.Fatalf("generated %s is not a valid siteswap: %v", ss, err)
			}
			if !ss.Prime() {
				continue
			}
			seen[ss.normalizeRotation().String()] = struct{}{}
		}
	}
	return slices.Sorted(maps.Keys(seen))
}

// searchedPrimes runs the graph search and returns its patterns in the same
// canonical form as bruteForcePrimes.
func searchedPrimes(t *testing.T, s PrimeSearch) []string {
	t.Helper()
	res, err := s.Run()
	if err != nil {
		t.Fatalf("Run(): %v", err)
	}
	got := make([]string, 0, len(res.Patterns))
	for _, ss := range res.Patterns {
		got = append(got, ss.normalizeRotation().String())
	}
	slices.Sort(got)
	if dup := firstDuplicate(got); dup != "" {
		t.Errorf("search returned %q more than once", dup)
	}
	return got
}

func firstDuplicate(sorted []string) string {
	for i := 1; i < len(sorted); i++ {
		if sorted[i] == sorted[i-1] {
			return sorted[i]
		}
	}
	return ""
}

func TestPrimeSearchMatchesGenerator(t *testing.T) {
	for _, tc := range smallGraphs {
		t.Run(fmt.Sprintf("%d_%d", tc.props, tc.maxHeight), func(t *testing.T) {
			want := bruteForcePrimes(t, tc.props, tc.maxHeight, tc.maxPeriod)
			got := searchedPrimes(t, NewPrimeSearch(tc.props, tc.maxHeight).
				WithPeriodRange(1, tc.maxPeriod))
			if diff := cmp.Diff(want, got); diff != "" {
				t.Errorf("prime patterns differ (-generator +search):\n%s", diff)
			}
		})
	}
}

// TestPrimeSearchCountsMatchGenerator checks the per-period counts, which are
// what the count-only mode reports, against the generator.
func TestPrimeSearchCountsMatchGenerator(t *testing.T) {
	for _, tc := range smallGraphs {
		t.Run(fmt.Sprintf("%d_%d", tc.props, tc.maxHeight), func(t *testing.T) {
			want := make([]uint64, tc.maxPeriod+1)
			for period := 1; period <= tc.maxPeriod; period++ {
				all, err := NewGenerator(tc.props, period, tc.maxHeight).Generate()
				if err != nil {
					t.Fatalf("Generate: %v", err)
				}
				for _, ss := range all {
					if err := ss.Validate(); err != nil {
						t.Fatalf("generated %s is not a valid siteswap: %v", ss, err)
					}
					if ss.Prime() {
						want[period]++
					}
				}
			}

			res, err := NewPrimeSearch(tc.props, tc.maxHeight).
				WithPeriodRange(1, tc.maxPeriod).WithCountOnly().Run()
			if err != nil {
				t.Fatalf("Run(): %v", err)
			}
			if len(res.Patterns) != 0 {
				t.Errorf("count only search returned %d patterns", len(res.Patterns))
			}
			if diff := cmp.Diff(want, res.Counts[:tc.maxPeriod+1]); diff != "" {
				t.Errorf("counts by period differ (-generator +search):\n%s", diff)
			}
		})
	}
}

// TestPrimeSearchAlgorithmsAgree checks that the marking search, which prunes
// branches using the minimum period, finds exactly what the plain search finds.
func TestPrimeSearchAlgorithmsAgree(t *testing.T) {
	for _, tc := range smallGraphs {
		t.Run(fmt.Sprintf("%d_%d", tc.props, tc.maxHeight), func(t *testing.T) {
			bound := NewPrimeSearch(tc.props, tc.maxHeight)
			res, err := bound.WithCountOnly().Run()
			if err != nil {
				t.Fatalf("Run(): %v", err)
			}

			for minPeriod := 1; minPeriod <= res.Bound; minPeriod++ {
				base := NewPrimeSearch(tc.props, tc.maxHeight).
					WithPeriodRange(minPeriod, res.Bound)
				plain := searchedPrimes(t, base.WithAlgorithm(PrimeAlgorithmNormal))
				marking := searchedPrimes(t, base.WithAlgorithm(PrimeAlgorithmMarking))
				if diff := cmp.Diff(plain, marking); diff != "" {
					t.Fatalf("minPeriod %d: marking differs from plain (-plain +marking):\n%s",
						minPeriod, diff)
				}
			}
		})
	}
}

// TestPrimeSearchPatternsArePrime is a self check on the results: every pattern
// must be valid, prime, within the requested period range, and use only
// permitted throw heights.
func TestPrimeSearchPatternsArePrime(t *testing.T) {
	for _, tc := range smallGraphs {
		t.Run(fmt.Sprintf("%d_%d", tc.props, tc.maxHeight), func(t *testing.T) {
			res, err := NewPrimeSearch(tc.props, tc.maxHeight).
				WithPeriodRange(2, tc.maxPeriod).Run()
			if err != nil {
				t.Fatalf("Run(): %v", err)
			}
			if len(res.Patterns) == 0 {
				t.Fatal("no patterns found")
			}
			for _, ss := range res.Patterns {
				if err := ss.Validate(); err != nil {
					t.Errorf("%s is not a valid siteswap: %v", ss, err)
					continue
				}
				if !ss.Prime() {
					t.Errorf("%s is not prime", ss)
				}
				if ss.Props() != tc.props {
					t.Errorf("%s has %d props, want %d", ss, ss.Props(), tc.props)
				}
				if p := ss.Period(); p < 2 || p > tc.maxPeriod {
					t.Errorf("%s has period %d, outside [2, %d]", ss, p, tc.maxPeriod)
				}
				if h := ss.Height(); h > tc.maxHeight {
					t.Errorf("%s has throw %d above max height %d", ss, h, tc.maxHeight)
				}
			}
		})
	}
}

// TestPrimeSearchCanonicalRotation checks the rotation the search reports: a
// pattern is rooted at the lowest numbered state of its cycle, which is what
// makes each cycle turn up exactly once.
func TestPrimeSearchCanonicalRotation(t *testing.T) {
	for _, tc := range smallGraphs {
		t.Run(fmt.Sprintf("%d_%d", tc.props, tc.maxHeight), func(t *testing.T) {
			res, err := NewPrimeSearch(tc.props, tc.maxHeight).
				WithPeriodRange(1, tc.maxPeriod).WithDualGraph(false).Run()
			if err != nil {
				t.Fatalf("Run(): %v", err)
			}
			for _, ss := range res.Patterns {
				states := ss.VStates()
				lowest := slices.Min(states)
				if states[0] != lowest {
					t.Errorf("%s starts at state %s, but %s is lower",
						ss, states[0], lowest)
				}
			}
		})
	}
}

func TestPrimeSearchGroundMode(t *testing.T) {
	for _, tc := range smallGraphs {
		t.Run(fmt.Sprintf("%d_%d", tc.props, tc.maxHeight), func(t *testing.T) {
			base := NewPrimeSearch(tc.props, tc.maxHeight).WithPeriodRange(1, tc.maxPeriod)
			all := searchedPrimes(t, base)
			ground := searchedPrimes(t, base.WithGroundMode(PrimeGroundOnly))
			excited := searchedPrimes(t, base.WithGroundMode(PrimeExcitedOnly))

			if diff := cmp.Diff(all, slices.Sorted(slices.Values(append(ground, excited...)))); diff != "" {
				t.Errorf("ground and excited do not partition all patterns (-all +split):\n%s", diff)
			}

			for _, ss := range mustPatterns(t, base.WithGroundMode(PrimeGroundOnly)) {
				if ss.Excited() {
					t.Errorf("%s is excited but was found in ground mode", ss)
				}
			}
			for _, ss := range mustPatterns(t, base.WithGroundMode(PrimeExcitedOnly)) {
				if !ss.Excited() {
					t.Errorf("%s is a ground pattern but was found in excited mode", ss)
				}
			}
		})
	}
}

func mustPatterns(t *testing.T, s PrimeSearch) []*VanillaSiteswap {
	t.Helper()
	res, err := s.Run()
	if err != nil {
		t.Fatalf("Run(): %v", err)
	}
	return res.Patterns
}

func TestPrimeSearchWithHeights(t *testing.T) {
	heights := []Height{0, 1, 4, 5}
	got := searchedPrimes(t, NewPrimeSearch(3, 5).WithHeights(heights).WithPeriodRange(1, 8))

	want := make([]string, 0)
	for _, ss := range mustPatterns(t, NewPrimeSearch(3, 5).WithPeriodRange(1, 8)) {
		allowed := true
		for _, h := range ss.heights {
			if !slices.Contains(heights, h) {
				allowed = false
				break
			}
		}
		if allowed {
			want = append(want, ss.normalizeRotation().String())
		}
	}
	slices.Sort(want)

	if diff := cmp.Diff(want, got); diff != "" {
		t.Errorf("restricted heights differ (-filtered +searched):\n%s", diff)
	}
	if len(got) == 0 {
		t.Fatal("expected some patterns with heights 0,1,4,5")
	}

	// excluded throws have to be remapped when the dual graph is searched
	viaDual := searchedPrimes(t, NewPrimeSearch(3, 5).WithHeights(heights).
		WithPeriodRange(1, 8).WithDualGraph(true))
	if diff := cmp.Diff(got, viaDual); diff != "" {
		t.Errorf("dual search with restricted heights differs (-direct +dual):\n%s", diff)
	}
}

func TestPrimeSearchKnownPatterns(t *testing.T) {
	tests := []struct {
		props     int
		maxHeight Height
		period    int
		want      []string
	}{
		{3, 3, 1, []string{"3"}},
		{3, 5, 1, []string{"3"}},
		{3, 5, 2, []string{"42", "51"}},
		{3, 5, 3, []string{"441", "450", "522", "531"}},
		{3, 4, 4, []string{"4440"}},
		{2, 5, 3, []string{"330", "411", "420", "501"}},
		{1, 3, 3, []string{"300"}},
	}
	for _, tc := range tests {
		t.Run(fmt.Sprintf("%d_%d_%d", tc.props, tc.maxHeight, tc.period), func(t *testing.T) {
			got := searchedPrimes(t, NewPrimeSearch(tc.props, tc.maxHeight).WithPeriod(tc.period))
			want := slices.Clone(tc.want)
			slices.Sort(want)
			if diff := cmp.Diff(want, got); diff != "" {
				t.Errorf("patterns differ (-want +got):\n%s", diff)
			}
		})
	}
}

func TestPrimeSearchPeriodRange(t *testing.T) {
	res, err := NewPrimeSearch(3, 5).WithPeriodRange(4, 6).Run()
	if err != nil {
		t.Fatalf("Run(): %v", err)
	}
	for _, ss := range res.Patterns {
		if p := ss.Period(); p < 4 || p > 6 {
			t.Errorf("%s has period %d, outside [4, 6]", ss, p)
		}
	}

	// the same patterns must show up when searching each period separately
	var separate []string
	for period := 4; period <= 6; period++ {
		separate = append(separate, searchedPrimes(t, NewPrimeSearch(3, 5).WithPeriod(period))...)
	}
	slices.Sort(separate)

	combined := searchedPrimes(t, NewPrimeSearch(3, 5).WithPeriodRange(4, 6))
	if diff := cmp.Diff(separate, combined); diff != "" {
		t.Errorf("per period and combined searches differ (-separate +combined):\n%s", diff)
	}
}

func TestPrimeSearchValidation(t *testing.T) {
	tests := []struct {
		name   string
		search PrimeSearch
	}{
		{"zero props", NewPrimeSearch(0, 5)},
		{"negative props", NewPrimeSearch(-1, 5)},
		{"height below props", NewPrimeSearch(5, 3)},
		{"height above max", NewPrimeSearch(3, MaxThrowHeight+1)},
		{"min period zero", NewPrimeSearch(3, 5).WithPeriodRange(0, 4)},
		{"max below min", NewPrimeSearch(3, 5).WithPeriodRange(5, 4)},
		{"allowed height too big", NewPrimeSearch(3, 5).WithHeights([]Height{0, 9})},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := tc.search.Run(); err == nil {
				t.Error("expected an error")
			}
		})
	}
}

// TestPrimeSearchEmptyResult covers the graphs where the search legitimately
// finds nothing: a period beyond the bound, or a height set that leaves no
// usable states.
func TestPrimeSearchEmptyResult(t *testing.T) {
	tests := []struct {
		name   string
		search PrimeSearch
	}{
		{"period beyond bound", NewPrimeSearch(3, 5).WithPeriod(9)},
		{"no heights", NewPrimeSearch(3, 5).WithHeights([]Height{})},
		{"only the 0 throw", NewPrimeSearch(3, 5).WithHeights([]Height{0})},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			res, err := tc.search.Run()
			if err != nil {
				t.Fatalf("Run(): %v", err)
			}
			if len(res.Patterns) != 0 {
				t.Errorf("expected no patterns, got %v", res.Patterns)
			}
		})
	}
}

//------------------------------------------------------------------------------
// Golden data from jprime itself
//------------------------------------------------------------------------------

// jprimeRun is a parsed `jprime <b> <h> 1- -count` output file; see
// testdata/jprime/README.md.
type jprimeRun struct {
	props        int
	maxHeight    Height
	states       int
	shiftCycles  int
	shortCycles  int
	lengthBound  int
	patterns     uint64
	nodes        uint64
	excluded     []Height
	countsByName map[int]uint64
}

func parseJprimeRun(t *testing.T, path string) jprimeRun {
	t.Helper()
	f, err := os.Open(path)
	if err != nil {
		t.Fatalf("open %s: %v", path, err)
	}
	defer func() { _ = f.Close() }()

	run := jprimeRun{countsByName: make(map[int]uint64)}
	inCounts := false
	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimRight(scanner.Text(), " ")
		if line == "" {
			continue
		}
		if inCounts {
			period, count, ok := strings.Cut(line, ",")
			if !ok {
				t.Fatalf("%s: malformed counts line %q", path, line)
			}
			run.countsByName[atoi(t, period)] = uint64(atoi(t, count))
			continue
		}
		switch {
		case line == "counts":
			inCounts = true
		case strings.HasPrefix(line, "command line"):
			// "jprime <b> <h> ... [-x <throw>...] ..."
			fields := strings.Fields(line)
			run.props = atoi(t, fields[3])
			run.maxHeight = Height(atoi(t, fields[4]))
			for i := 5; i < len(fields); i++ {
				if fields[i] != "-x" {
					continue
				}
				for i++; i < len(fields) && !strings.HasPrefix(fields[i], "-"); i++ {
					run.excluded = append(run.excluded, Height(atoi(t, fields[i])))
				}
				break
			}
		case strings.HasPrefix(line, "states (in mem)"):
			// not needed
		case strings.HasPrefix(line, "states"):
			run.states = atoi(t, strings.Fields(line)[1])
		case strings.HasPrefix(line, "shift cycles"):
			run.shiftCycles = atoi(t, strings.Fields(line)[2])
		case strings.HasPrefix(line, "short cycles"):
			run.shortCycles = atoi(t, strings.Fields(line)[2])
		case strings.HasPrefix(line, "length bound"), strings.HasPrefix(line, "period bound"):
			run.lengthBound = atoi(t, strings.Fields(line)[2])
		case strings.HasPrefix(line, "patterns (total)"):
			// not needed
		case strings.HasPrefix(line, "patterns"):
			fields := strings.Fields(line)
			if len(fields) > 1 {
				run.patterns = uint64(atoi(t, fields[1]))
			}
		case strings.HasPrefix(line, "nodes completed"):
			run.nodes = uint64(atoi(t, strings.Fields(line)[2]))
		}
	}
	if err := scanner.Err(); err != nil {
		t.Fatalf("read %s: %v", path, err)
	}
	if run.props == 0 {
		t.Fatalf("%s: no command line found", path)
	}
	return run
}

// allowedHeights inverts the run's -x list into the allow list the Go API takes.
func (r jprimeRun) allowedHeights() []Height {
	allowed := make([]Height, 0, r.maxHeight+1)
	for v := Height(0); v <= r.maxHeight; v++ {
		if !slices.Contains(r.excluded, v) {
			allowed = append(allowed, v)
		}
	}
	return allowed
}

func atoi(t *testing.T, s string) int {
	t.Helper()
	n, err := strconv.Atoi(strings.TrimSpace(s))
	if err != nil {
		t.Fatalf("parse %q: %v", s, err)
	}
	return n
}

// TestPrimeSearchAgainstJprime replays jprime's own count runs and compares the
// graph size, period bound, per-period pattern counts and search tree node
// count. Matching node counts means the port explores the same tree in the same
// order, not merely that it arrives at the same answer.
//
// The runs named `<objects>_<max throw>_x<throws>_count` exclude throw values
// with jprime's -x flag, which also exercises the dual graph's remapping of
// them.
//
// Each run is repeated with several workers, more of them than there are
// CPUs, so that they split work between them: the counts and node counts must
// come out exactly the same however the tree was divided.
func TestPrimeSearchAgainstJprime(t *testing.T) {
	splits := make(map[int]int)
	for _, workers := range []int{1, 2, 3, 16} {
		t.Run(fmt.Sprintf("workers=%d", workers), func(t *testing.T) {
			splits[workers] = replayJprimeRuns(t, workers)
		})
	}
	if splits[1] != 0 {
		t.Errorf("a single worker split its work %d times", splits[1])
	}
	if splits[16] == 0 {
		t.Error("16 workers never split work between them, so splitting went untested")
	}
}

// replayJprimeRuns checks every jprime run with the given number of workers,
// and returns how many times they split work in all.
func replayJprimeRuns(t *testing.T, workers int) int {
	t.Helper()
	splits := 0
	files, err := filepath.Glob(filepath.Join("testdata", "jprime", "*_count.txt"))
	if err != nil {
		t.Fatalf("glob: %v", err)
	}
	if len(files) == 0 {
		t.Fatal("no jprime golden files found")
	}

	for _, path := range files {
		name := filepath.Base(path)
		t.Run(name, func(t *testing.T) {
			run := parseJprimeRun(t, path)

			search := NewPrimeSearch(run.props, run.maxHeight).WithCountOnly().WithWorkers(workers)
			if len(run.excluded) > 0 {
				search = search.WithHeights(run.allowedHeights())
			}

			graph, err := newPrimeGraph(run.props, run.maxHeight, nil)
			if err != nil {
				t.Fatalf("newPrimeGraph: %v", err)
			}
			if graph.numStates != run.states {
				t.Errorf("states = %d, want %d", graph.numStates, run.states)
			}
			if graph.numCycles != run.shiftCycles {
				t.Errorf("shift cycles = %d, want %d", graph.numCycles, run.shiftCycles)
			}
			if graph.numShortCycles != run.shortCycles {
				t.Errorf("short cycles = %d, want %d", graph.numShortCycles, run.shortCycles)
			}

			res, err := search.Run()
			if err != nil {
				t.Fatalf("Run(): %v", err)
			}
			// jprime derives its period bound from the unrestricted graph, so
			// it is only comparable when no throw values were excluded; ours
			// comes from the graph actually searched and can be tighter.
			if len(run.excluded) == 0 && res.Bound != run.lengthBound {
				t.Errorf("period bound = %d, want %d", res.Bound, run.lengthBound)
			}

			var total uint64
			for period, count := range res.Counts {
				if count != run.countsByName[period] {
					t.Errorf("period %d: count = %d, want %d",
						period, count, run.countsByName[period])
				}
				total += count
			}
			if total != run.patterns {
				t.Errorf("total patterns = %d, want %d", total, run.patterns)
			}
			if res.Nodes != run.nodes {
				t.Errorf("nodes completed = %d, want %d", res.Nodes, run.nodes)
			}
			if res.Workers != workers {
				t.Errorf("workers = %d, want %d", res.Workers, workers)
			}
			splits += res.Splits
		})
	}
	return splits
}

// TestPrimeSearchDualGraphAgrees checks that searching the dual graph, which
// the search does on its own whenever the maximum throw is more than twice the
// number of objects, finds exactly the same patterns.
func TestPrimeSearchDualGraphAgrees(t *testing.T) {
	for _, tc := range smallGraphs {
		t.Run(fmt.Sprintf("%d_%d", tc.props, tc.maxHeight), func(t *testing.T) {
			if int(tc.maxHeight) == 2*tc.props {
				t.Skip("self dual")
			}
			base := NewPrimeSearch(tc.props, tc.maxHeight).WithPeriodRange(1, tc.maxPeriod)
			direct := searchedPrimes(t, base.WithDualGraph(false))
			viaDual := searchedPrimes(t, base.WithDualGraph(true))
			if diff := cmp.Diff(direct, viaDual); diff != "" {
				t.Errorf("dual search differs (-direct +dual):\n%s", diff)
			}
		})
	}
}

// notationsOfPatterns renders a pattern list for comparison.
func notationsOfPatterns(patterns []*VanillaSiteswap) []string {
	res := make([]string, len(patterns))
	for i, p := range patterns {
		res[i] = p.String()
	}
	return res
}

// WithPatternFunc must find exactly what Search collects - the streaming path
// is only useful if it is the same search. A single worker finds them in the
// same order too; several find them in an order of their own.
func TestPrimeSearchWithPatternFunc(t *testing.T) {
	tests := []struct {
		name   string
		search PrimeSearch
	}{
		{"short periods", NewPrimeSearch(3, 5).WithPeriodRange(1, 4)},
		{"long periods", NewPrimeSearch(3, 5).WithPeriodRange(6, 0)},
		{"dual graph", NewPrimeSearch(2, 7).WithPeriodRange(1, 0)},
		{"marking", NewPrimeSearch(3, 6).WithAlgorithm(PrimeAlgorithmMarking).WithPeriodRange(1, 0)},
		{"restricted heights", NewPrimeSearch(3, 6).WithHeights([]Height{0, 3, 4, 5, 6})},
		{"large", NewPrimeSearch(4, 7).WithPeriodRange(1, 8)},
	}

	for _, tt := range tests {
		for _, workers := range []int{1, 4} {
			t.Run(fmt.Sprintf("%s/workers=%d", tt.name, workers), func(t *testing.T) {
				search := tt.search.WithWorkers(workers)
				want, err := search.Search()
				if err != nil {
					t.Fatalf("Search(): %v", err)
				}
				var got []*VanillaSiteswap
				res, err := search.WithPatternFunc(func(p *VanillaSiteswap) bool {
					got = append(got, p)
					return true
				}).Run()
				if err != nil {
					t.Fatalf("Run() with a pattern func: %v", err)
				}
				if res.Stopped {
					t.Error("the search reported itself stopped although the callback never declined")
				}
				if len(res.Patterns) != 0 {
					t.Errorf("Run() collected %d patterns although they were streamed", len(res.Patterns))
				}
				wantNotations, gotNotations := notationsOfPatterns(want), notationsOfPatterns(got)
				if workers > 1 {
					slices.Sort(wantNotations)
					slices.Sort(gotNotations)
				}
				if diff := cmp.Diff(wantNotations, gotNotations); diff != "" {
					t.Errorf("streamed patterns differ (-want +got):\n%s", diff)
				}
			})
		}
	}
}

// Declining a pattern stops the walk, so a caller that only wants the first
// few does not pay for the rest of the graph. However many workers there are,
// the callback is not called again once it has declined.
func TestPrimeSearchPatternFuncStops(t *testing.T) {
	const want = 3
	full, err := NewPrimeSearch(4, 8).WithPeriodRange(1, 10).WithWorkers(1).Run()
	if err != nil {
		t.Fatalf("Run(): %v", err)
	}
	for _, workers := range []int{1, 4} {
		t.Run(fmt.Sprintf("workers=%d", workers), func(t *testing.T) {
			var got int
			res, err := NewPrimeSearch(4, 8).WithPeriodRange(1, 10).WithWorkers(workers).
				WithPatternFunc(func(*VanillaSiteswap) bool {
					got++
					return got < want
				}).Run()
			if err != nil {
				t.Fatalf("Run(): %v", err)
			}
			if got != want {
				t.Errorf("the callback saw %d patterns after declining at %d", got, want)
			}
			if !res.Stopped {
				t.Error("Stopped is not set although the callback declined")
			}
			if res.Nodes >= full.Nodes {
				t.Errorf("the stopped search visited %d nodes, no fewer than the full %d", res.Nodes, full.Nodes)
			}
		})
	}
}

// Collected patterns come out in the order a single worker finds them, however
// many workers there are, so results do not change from run to run.
func TestPrimeSearchWorkersKeepOrder(t *testing.T) {
	tests := []struct {
		name   string
		search PrimeSearch
	}{
		{"all", NewPrimeSearch(4, 7).WithPeriodRange(1, 9)},
		{"excited", NewPrimeSearch(4, 7).WithPeriodRange(1, 9).WithGroundMode(PrimeExcitedOnly)},
		{"dual graph", NewPrimeSearch(2, 9).WithPeriodRange(1, 0)},
		{"marking", NewPrimeSearch(3, 7).WithAlgorithm(PrimeAlgorithmMarking).WithPeriodRange(12, 0)},
		{"restricted heights", NewPrimeSearch(4, 8).WithPeriodRange(1, 8).WithHeights([]Height{0, 2, 4, 5, 7, 8})},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			want, err := tt.search.WithWorkers(1).Run()
			if err != nil {
				t.Fatalf("Run(): %v", err)
			}
			for _, workers := range []int{2, 5, 16} {
				got, err := tt.search.WithWorkers(workers).Run()
				if err != nil {
					t.Fatalf("Run() with %d workers: %v", workers, err)
				}
				if diff := cmp.Diff(notationsOfPatterns(want.Patterns), notationsOfPatterns(got.Patterns)); diff != "" {
					t.Errorf("%d workers found different patterns (-1 worker +%d):\n%s", workers, workers, diff)
				}
				if diff := cmp.Diff(want.Counts, got.Counts); diff != "" {
					t.Errorf("%d workers counted differently (-1 worker +%d):\n%s", workers, workers, diff)
				}
				if got.Nodes != want.Nodes {
					t.Errorf("%d workers completed %d nodes, 1 worker %d", workers, got.Nodes, want.Nodes)
				}
			}
		})
	}
}

// The default is a worker per CPU the Go runtime may use.
func TestPrimeSearchDefaultWorkers(t *testing.T) {
	res, err := NewPrimeSearch(3, 5).Run()
	if err != nil {
		t.Fatalf("Run(): %v", err)
	}
	if want := runtime.GOMAXPROCS(0); res.Workers != want {
		t.Errorf("workers = %d, want GOMAXPROCS = %d", res.Workers, want)
	}
}
