package siteswap

// This file is a port of the prime pattern search of jprime
// (https://github.com/jkboyce/jprime, MIT licensed, (C) Jack Boyce): the
// NORMAL and NORMAL_MARKING variants of Worker::gen_loops() in
// src/cpu/GenLoopsRecursive.cc, together with the setup around them in
// src/cpu/Worker.cc and src/common/Coordinator.cc.
//
// Prime patterns are the siteswaps that visit no state twice, equivalently the
// simple cycles of the juggling graph (see primegraph.go). The search is a
// depth first walk over that graph, rooted at each state in turn: rooting at
// state `start` marks every lower numbered state as used, so each cycle is
// found exactly once, from its lowest numbered state.
//
// Not ported (yet): the work-stealing split across threads, the CUDA back end,
// SUPER mode for superprime patterns, and the single-period graph. This search
// is single threaded, and the iterative variants of gen_loops() are left out
// because the recursive ones compute the same thing.

import (
	"fmt"
)

// PrimeAlgorithm selects the depth first search variant used by a PrimeSearch.
type PrimeAlgorithm int

const (
	// PrimeAlgorithmAuto picks marking for long periods and plain otherwise.
	PrimeAlgorithmAuto PrimeAlgorithm = iota
	// PrimeAlgorithmNormal is the plain depth first search.
	PrimeAlgorithmNormal
	// PrimeAlgorithmMarking additionally tracks the states that link throws
	// strand, to abandon branches that can no longer reach the minimum period.
	// It costs more per node, so it only pays off for long periods.
	PrimeAlgorithmMarking
)

func (a PrimeAlgorithm) String() string {
	switch a {
	case PrimeAlgorithmAuto:
		return "auto"
	case PrimeAlgorithmNormal:
		return "normal"
	case PrimeAlgorithmMarking:
		return "normal_marking"
	default:
		return fmt.Sprintf("PrimeAlgorithm(%d)", int(a))
	}
}

// PrimeGroundMode restricts which states a pattern may be rooted at.
type PrimeGroundMode int

const (
	// PrimeGroundAll searches from every state.
	PrimeGroundAll PrimeGroundMode = iota
	// PrimeGroundOnly searches only ground state patterns.
	PrimeGroundOnly
	// PrimeExcitedOnly searches only excited state patterns.
	PrimeExcitedOnly
)

// PrimeSearch enumerates the prime vanilla siteswaps for a given number of
// props and maximum throw height.
//
// The zero value is not usable; start from NewPrimeSearch and apply the With
// options, mirroring VanillaGenerator.
type PrimeSearch struct {
	Props     int
	MaxHeight Height

	periodMin      int
	periodMax      int // 0 means "up to the theoretical bound"
	allowedHeights []Height
	ground         PrimeGroundMode
	algorithm      PrimeAlgorithm
	countOnly      bool
	dual           *bool // nil means "decide automatically"
	patternFunc    func(*VanillaSiteswap) bool
}

// NewPrimeSearch creates a search for the prime patterns with `props` objects
// and throws of at most `maxHeight`.
//
// By default it finds prime patterns of every period, from every start state.
func NewPrimeSearch(props int, maxHeight Height) PrimeSearch {
	return PrimeSearch{
		Props:     props,
		MaxHeight: maxHeight,
		periodMin: 1,
	}
}

// WithPeriodRange restricts the reported patterns to periods in
// [periodMin, periodMax]. A periodMax of 0 means the theoretical bound for the
// graph, which is also the default.
func (s PrimeSearch) WithPeriodRange(periodMin, periodMax int) PrimeSearch {
	s.periodMin = periodMin
	s.periodMax = periodMax
	return s
}

// WithPeriod restricts the reported patterns to exactly the given period.
func (s PrimeSearch) WithPeriod(period int) PrimeSearch {
	return s.WithPeriodRange(period, period)
}

// WithHeights restricts the search to the given throw heights. Throw values
// outside the list are removed from the graph before the search starts.
func (s PrimeSearch) WithHeights(heights []Height) PrimeSearch {
	s.allowedHeights = heights
	return s
}

// WithGroundMode restricts the search to ground or excited patterns.
func (s PrimeSearch) WithGroundMode(mode PrimeGroundMode) PrimeSearch {
	s.ground = mode
	return s
}

// WithAlgorithm forces a search variant instead of choosing one automatically.
// Both variants find the same patterns; this exists for testing and benchmarks.
func (s PrimeSearch) WithAlgorithm(alg PrimeAlgorithm) PrimeSearch {
	s.algorithm = alg
	return s
}

// WithCountOnly skips building the patterns and only counts them, which is
// what the counts in PrimeSearchResult are for.
func (s PrimeSearch) WithCountOnly() PrimeSearch {
	s.countOnly = true
	return s
}

// WithDualGraph forces the dual graph on or off instead of choosing
// automatically. Both find the same patterns; this exists for testing and
// benchmarks.
func (s PrimeSearch) WithDualGraph(dual bool) PrimeSearch {
	s.dual = &dual
	return s
}

// WithPatternFunc streams every pattern to fn as it is found, instead of
// collecting them into PrimeSearchResult.Patterns (which stays empty).
// Returning false from fn stops the search, leaving PrimeSearchResult.Stopped
// set; the counts then only cover the part of the graph that was walked.
func (s PrimeSearch) WithPatternFunc(fn func(*VanillaSiteswap) bool) PrimeSearch {
	s.patternFunc = fn
	return s
}

// PrimeSearchResult holds the outcome of a PrimeSearch.
type PrimeSearchResult struct {
	// Patterns are the prime patterns found, one per rotation class. Each is
	// rooted at the lowest numbered state of its cycle in the graph that was
	// searched, so when Dual is set the rotation is the dual of that rather
	// than canonical. Empty when the search was count only.
	Patterns []*VanillaSiteswap

	// Counts is indexed by period: Counts[n] is the number of prime patterns
	// of period n. Only the entries for periods within the requested range are
	// guaranteed complete, because the marking algorithm prunes branches using
	// the minimum period.
	Counts []uint64

	// Bound is the upper bound on the period of a prime pattern in this graph.
	Bound int

	// Algorithm is the variant that ran.
	Algorithm PrimeAlgorithm

	// Dual reports whether the search ran on the dual graph.
	Dual bool

	// Nodes is the number of search tree nodes completed, a measure of work
	// done that is comparable with jprime's own node counts.
	Nodes uint64

	// Stopped reports that the callback installed by WithPatternFunc asked the
	// search to stop, so the walk is incomplete.
	Stopped bool
}

// GraphStates reports how many states the search would walk, which is what its
// setup cost is proportional to. Callers choosing between this search and the
// generator can use it to tell the cheap searches from the expensive ones
// without building the graph.
//
// It returns 0 for parameters the search would reject.
func (s PrimeSearch) GraphStates() int {
	if s.Props < 1 || s.MaxHeight > MaxThrowHeight || int(s.MaxHeight) < s.Props {
		return 0
	}
	return choose(int(s.MaxHeight), s.searchProps())
}

// Search runs the search and returns the patterns found.
func (s PrimeSearch) Search() ([]*VanillaSiteswap, error) {
	res, err := s.Run()
	if err != nil {
		return nil, err
	}
	return res.Patterns, nil
}

// Run performs the search.
func (s PrimeSearch) Run() (*PrimeSearchResult, error) {
	exclude, err := s.excludedThrows()
	if err != nil {
		return nil, err
	}
	if s.Props < 1 {
		return nil, fmt.Errorf("prime search: props must be at least 1, got %d", s.Props)
	}
	if s.periodMin < 1 {
		return nil, fmt.Errorf("prime search: min period must be at least 1, got %d", s.periodMin)
	}
	if s.periodMax != 0 && s.periodMax < s.periodMin {
		return nil, fmt.Errorf("prime search: max period %d must be >= min period %d", s.periodMax, s.periodMin)
	}

	// A pattern in graph (b,h) corresponds to one in graph (h-b,h), read
	// backwards with every throw t replaced by h-t. When h > 2b the dual graph
	// is the smaller of the two to walk, so jprime searches it instead and
	// dualizes the patterns on the way out.
	dual := s.useDualGraph()
	if dual {
		exclude = dualExclude(exclude, int(s.MaxHeight))
	}

	graph, err := newPrimeGraph(s.searchProps(), s.MaxHeight, exclude)
	if err != nil {
		return nil, err
	}
	fullStates := graph.numStates
	graph.validate()

	res := &PrimeSearchResult{Dual: dual}
	if graph.numStates == 0 {
		res.Counts = make([]uint64, s.periodMin+1)
		return res, nil
	}

	// maxLength[start] is the longest prime pattern that can be rooted at
	// `start`, or -1 when no pattern can be.
	maxLength := graph.primePeriodBounds()
	maxLength[0] = -1
	for start := 1; start <= graph.numStates; start++ {
		if start > graph.maxStartStateUsable[start] {
			maxLength[start] = -1
		}
	}

	// the bound falls monotonically as the start state rises, so the largest
	// entry is the bound for the graph as a whole
	for _, n := range maxLength {
		res.Bound = max(res.Bound, n)
	}
	nMax := s.periodMax
	if nMax == 0 {
		nMax = res.Bound
	}
	if nMax < s.periodMin {
		res.Counts = make([]uint64, s.periodMin+1)
		return res, nil
	}

	res.Algorithm = s.selectAlgorithm(res.Bound, fullStates == graph.numStates)

	w := &primeWorker{
		graph:       graph,
		dual:        dual,
		nMin:        s.periodMin,
		nMax:        nMax,
		marking:     res.Algorithm == PrimeAlgorithmMarking,
		countOnly:   s.countOnly,
		patternFunc: s.patternFunc,
		pattern:     make([]Height, nMax+1),
		used:        make([]int, graph.numStates+1),
		counts:      make([]uint64, nMax+1),
	}
	if w.marking {
		w.excludeTail, w.excludeHead = graph.excludeStates()
		w.deadStates = make([]int, graph.numCycles)
	}

	first, last := 1, graph.numStates
	if s.ground == PrimeExcitedOnly {
		first = 2
	}
	if s.ground == PrimeGroundOnly {
		last = 1
	}

	for start := first; start <= last && !w.stopped; start++ {
		if maxLength[start] == -1 {
			continue // no prime pattern can be rooted here
		}
		if maxLength[start] < s.periodMin {
			// the bound only falls as `start` rises, so we are done
			break
		}
		w.startState = start
		w.maxPossible = maxLength[start]
		w.initializeWorkingVariables()
		w.genLoops()
	}

	res.Counts = w.counts
	res.Nodes = w.nodes
	res.Stopped = w.stopped
	if w.err != nil {
		return nil, w.err
	}
	res.Patterns, err = w.patterns()
	if err != nil {
		return nil, err
	}
	return res, nil
}

// searchProps returns the number of objects in the graph that is actually
// walked, which is the complement when searching the dual graph.
func (s PrimeSearch) searchProps() int {
	if s.useDualGraph() {
		return int(s.MaxHeight) - s.Props
	}
	return s.Props
}

// useDualGraph reports whether to search the dual graph. jprime switches over
// whenever the maximum throw is more than twice the number of objects, which is
// exactly when the dual graph has fewer objects and so fewer states.
func (s PrimeSearch) useDualGraph() bool {
	if s.dual != nil {
		return *s.dual
	}
	return int(s.MaxHeight) > 2*s.Props
}

// dualExclude maps an exclusion table into the dual graph, where throw value v
// stands for h-v.
func dualExclude(exclude []bool, h int) []bool {
	if exclude == nil {
		return nil
	}
	dual := make([]bool, h+1)
	for v, excluded := range exclude {
		dual[h-v] = excluded
	}
	return dual
}

// excludedThrows converts the allowed height list into the exclusion table the
// graph wants, indexed by throw value.
func (s PrimeSearch) excludedThrows() ([]bool, error) {
	if s.MaxHeight > MaxThrowHeight {
		return nil, fmt.Errorf("prime search: max height %d exceeds %d", s.MaxHeight, MaxThrowHeight)
	}
	if s.allowedHeights == nil {
		return nil, nil
	}
	exclude := make([]bool, s.MaxHeight+1)
	for i := range exclude {
		exclude[i] = true
	}
	for _, h := range s.allowedHeights {
		if h > s.MaxHeight {
			return nil, fmt.Errorf("prime search: allowed height %d exceeds max height %d", h, s.MaxHeight)
		}
		exclude[h] = false
	}
	return exclude, nil
}

// selectAlgorithm mirrors Coordinator::select_search_algorithm(): marking only
// pays for itself when the requested period is a large fraction of what the
// graph can supply, and it needs the full set of states to be present.
func (s PrimeSearch) selectAlgorithm(bound int, fullGraph bool) PrimeAlgorithm {
	if s.algorithm != PrimeAlgorithmAuto {
		return s.algorithm
	}
	if fullGraph && float64(s.periodMin) > 0.66*float64(bound) {
		return PrimeAlgorithmMarking
	}
	return PrimeAlgorithmNormal
}

//------------------------------------------------------------------------------
// The search itself
//------------------------------------------------------------------------------

// primeWorker holds the working state of one depth first search.
type primeWorker struct {
	graph     *primeGraph
	nMin      int
	nMax      int
	marking   bool
	countOnly bool
	dual      bool

	// set by WithPatternFunc: when non-nil, finished patterns are handed over
	// as they are found rather than recorded in `found`
	patternFunc func(*VanillaSiteswap) bool

	// set per start state
	startState int

	// working variables
	pattern     []Height // throw value at each position
	used        []int    // whether a state has been visited or is excluded
	pos         int      // current index in the pattern
	from        int      // current state number
	maxPossible int      // longest pattern still reachable from here

	// marking mode only
	excludeTail [][]int
	excludeHead [][]int
	deadStates  []int // excluded state count, by shift cycle number

	// results
	counts  []uint64
	nodes   uint64
	found   [][]Height
	founder []int // start state of each entry in `found`

	// stopped unwinds the recursion: set when patternFunc asked to stop, or
	// when building a pattern for it failed (the failure is kept in err)
	stopped bool
	err     error
}

// initializeWorkingVariables prepares `used`, and in marking mode `deadStates`,
// for a search rooted at w.startState.
//
// Every state below the root is off limits, which is what makes each cycle turn
// up exactly once. In marking mode the states those excluded states strand are
// marked too, so that `maxPossible` starts out consistent with `used`.
func (w *primeWorker) initializeWorkingVariables() {
	clear(w.used)
	w.pos = 0
	w.from = w.startState

	for i := 1; i < w.startState; i++ {
		w.used[i] = 1
		if !w.marking {
			continue
		}
		for _, sn := range w.excludeTail[i] {
			w.used[sn] = 1
		}
		for _, sn := range w.excludeHead[i] {
			w.used[sn] = 1
		}
	}

	if w.marking {
		clear(w.deadStates)
		for i := 1; i <= w.graph.numStates; i++ {
			if w.used[i] == 1 {
				w.deadStates[w.graph.cycleNum[i]]++
			}
		}
	}
}

func (w *primeWorker) genLoops() {
	if w.marking {
		w.genLoopsNormalMarking()
	} else {
		w.genLoopsNormal()
	}
}

// genLoopsNormal tries every allowed throw at the current position, recursing
// until the pattern closes back on the start state or nMax is reached.
func (w *primeWorker) genLoopsNormal() {
	om := w.graph.outMatrix[w.from]
	ov := w.graph.outThrowVal[w.from]
	oldFrom := w.from

	for col := range om {
		if w.stopped {
			break
		}
		to := om[col]
		if w.used[to] != 0 {
			continue
		}
		w.pattern[w.pos] = ov[col]

		if to == w.startState {
			w.handleFinishedPattern()
			continue
		}
		if w.pos+1 == w.nMax {
			continue
		}

		w.used[to]++
		w.pos++
		w.from = to
		w.genLoopsNormal()
		w.from = oldFrom
		w.pos--
		w.used[to]--
	}

	w.nodes++
}

// genLoopsNormalMarking is genLoopsNormal plus bookkeeping of the states that
// link throws strand, so a branch can be abandoned as soon as it can no longer
// produce a pattern of period nMin. The extra work only pays off when nMin is
// close to the bound for the graph.
func (w *primeWorker) genLoopsNormalMarking() {
	om := w.graph.outMatrix[w.from]
	ov := w.graph.outThrowVal[w.from]
	oldFrom := w.from
	didMarkTail := false

	for col := range om {
		if w.stopped {
			break
		}
		to := om[col]
		if w.used[to] != 0 {
			continue
		}
		throwval := ov[col]
		link := throwval != 0 && int(throwval) != w.graph.height

		if link && !didMarkTail {
			// columns are ordered by descending throw value, so every later
			// column is a link throw too; the tail marking depends only on the
			// state we are leaving, so once is enough
			if !w.markTail(oldFrom) {
				w.unmarkTail(oldFrom)
				w.nodes++
				return
			}
			didMarkTail = true
		}

		if to == w.startState {
			w.pattern[w.pos] = throwval
			w.handleFinishedPattern()
			continue
		}
		if w.pos+1 == w.nMax {
			continue
		}

		if link {
			if w.markHead(to) {
				w.pattern[w.pos] = throwval
				w.used[to]++
				w.pos++
				w.from = to
				w.genLoopsNormalMarking()
				w.from = oldFrom
				w.pos--
				w.used[to]--
			}
			w.unmarkHead(to)
		} else {
			w.pattern[w.pos] = throwval
			w.used[to]++
			w.pos++
			w.from = to
			w.genLoopsNormalMarking()
			w.from = oldFrom
			w.pos--
			w.used[to]--
		}
	}

	if didMarkTail {
		w.unmarkTail(oldFrom)
	}
	w.nodes++
}

// markTail excludes the states that a link throw out of `state` strands, and
// reports whether a pattern of period nMin is still reachable.
//
// States are excluded by flipping `used` rather than setting it, because a
// state can be stranded twice over, once by the tail of one link throw and once
// by the head of another. Flipping keeps the marking reversible and stops the
// double count from reaching maxPossible; a state flipped back to unused cannot
// affect the search anyway, since it ends in an object and so is only reachable
// by a shift throw.
func (w *primeWorker) markTail(state int) bool {
	return w.mark(w.excludeTail[state], w.graph.cycleNum[state])
}

// markHead excludes the states that a link throw into `state` strands.
func (w *primeWorker) markHead(state int) bool {
	return w.mark(w.excludeHead[state], w.graph.cycleNum[state])
}

func (w *primeWorker) mark(excluded []int, cycle int) bool {
	valid := true
	for _, sn := range excluded {
		w.used[sn] ^= 1
		if w.used[sn] == 0 {
			continue
		}
		w.deadStates[cycle]++
		// the first dead state on a cycle is free: a prime pattern has to miss
		// at least one state on every cycle it visits anyway
		if w.deadStates[cycle] > 1 {
			w.maxPossible--
			if w.maxPossible < w.nMin {
				valid = false
			}
		}
	}
	return valid
}

func (w *primeWorker) unmarkTail(state int) {
	w.unmark(w.excludeTail[state], w.graph.cycleNum[state])
}

func (w *primeWorker) unmarkHead(state int) {
	w.unmark(w.excludeHead[state], w.graph.cycleNum[state])
}

func (w *primeWorker) unmark(excluded []int, cycle int) {
	for _, sn := range excluded {
		w.used[sn] ^= 1
		if w.used[sn] != 0 {
			continue
		}
		w.deadStates[cycle]--
		if w.deadStates[cycle] > 0 {
			w.maxPossible++
		}
	}
}

func (w *primeWorker) handleFinishedPattern() {
	period := w.pos + 1
	w.counts[period]++
	if period < w.nMin || w.countOnly {
		return
	}
	heights := make([]Height, period)
	copy(heights, w.pattern[:period])
	if w.patternFunc == nil {
		w.found = append(w.found, heights)
		w.founder = append(w.founder, w.startState)
		return
	}
	ss, err := w.build(heights, w.startState)
	if err != nil {
		w.err = err
		w.stopped = true
		return
	}
	if !w.patternFunc(ss) {
		w.stopped = true
	}
}

// dualHeights maps a pattern of the dual graph back to the graph the caller
// asked about: the throws run backwards, each replaced by its complement.
func dualHeights(heights []Height, h int) []Height {
	dual := make([]Height, len(heights))
	for i := range heights {
		dual[i] = Height(h) - heights[len(heights)-1-i]
	}
	return dual
}

// patterns turns the recorded throw sequences into validated siteswaps.
func (w *primeWorker) patterns() ([]*VanillaSiteswap, error) {
	res := make([]*VanillaSiteswap, 0, len(w.found))
	for i, heights := range w.found {
		ss, err := w.build(heights, w.founder[i])
		if err != nil {
			return nil, err
		}
		res = append(res, ss)
	}
	return res, nil
}

// build turns one recorded throw sequence into a validated siteswap, mapping it
// out of the dual graph first when that is the one that was walked.
func (w *primeWorker) build(heights []Height, founder int) (*VanillaSiteswap, error) {
	if w.dual {
		heights = dualHeights(heights, w.graph.height)
	}
	ss := Vanilla(heights...)
	if err := ss.Validate(); err != nil {
		return nil, fmt.Errorf("prime search: pattern %v from state %s is invalid: %w",
			Heights(heights), w.graph.stateString(founder), err)
	}
	return ss, nil
}
