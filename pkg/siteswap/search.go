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
// The search runs on several goroutines that balance the work between them by
// stealing it from each other, as jprime's worker threads do; see
// search_work.go.
//
// Not ported (yet): the CUDA back end, SUPER mode for superprime patterns, and
// the single-period graph. The iterative variants of gen_loops() are left out
// because the recursive ones compute the same thing.

import (
	"cmp"
	"fmt"
	"runtime"
	"slices"
	"sync"
	"sync/atomic"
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
	workers        int   // 0 means runtime.GOMAXPROCS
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

// WithWorkers sets how many goroutines share the search. The default of 0 means
// runtime.GOMAXPROCS(0), and 1 runs the search on the calling goroutine alone.
//
// The patterns, counts and node count do not depend on the number of workers;
// only the order in which WithPatternFunc sees the patterns does.
func (s PrimeSearch) WithWorkers(n int) PrimeSearch {
	s.workers = n
	return s
}

// WithPatternFunc streams every pattern to fn as it is found, instead of
// collecting them into PrimeSearchResult.Patterns (which stays empty).
// Returning false from fn stops the search, leaving PrimeSearchResult.Stopped
// set; the counts then only cover the part of the graph that was walked.
//
// fn is never called concurrently, but with more than one worker it may be
// called from several goroutines, and the order of the patterns varies from
// run to run.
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
	//
	// They are in the order a single worker finds them, whatever the number
	// of workers.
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

	// Workers is the number of goroutines that shared the search, and Splits
	// how many times one of them handed part of its work to an idle one.
	Workers int
	Splits  int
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

	first, last := 1, graph.numStates
	if s.ground == PrimeExcitedOnly {
		first = 2
	}
	if s.ground == PrimeGroundOnly {
		last = 1
	}

	res.Workers = s.workers
	if res.Workers <= 0 {
		res.Workers = runtime.GOMAXPROCS(0)
	}
	pool := newPrimePool(primeWork{startState: first, endState: last})
	var excludeTail, excludeHead [][]int
	if res.Algorithm == PrimeAlgorithmMarking {
		excludeTail, excludeHead = graph.excludeStates()
	}
	for range res.Workers {
		w := &primeWorker{
			graph:       graph,
			pool:        pool,
			maxLength:   maxLength,
			dual:        dual,
			nMin:        s.periodMin,
			nMax:        nMax,
			marking:     res.Algorithm == PrimeAlgorithmMarking,
			countOnly:   s.countOnly,
			patternFunc: s.patternFunc,
			pattern:     isolated[Height](nMax + 1),
			used:        isolated[int](graph.numStates + 1),
			counts:      isolated[uint64](nMax + 1),
		}
		if w.marking {
			w.excludeTail, w.excludeHead = excludeTail, excludeHead
			w.deadStates = isolated[int](graph.numCycles)
		}
		pool.workers = append(pool.workers, w)
	}

	// the calling goroutine is the first worker
	var wg sync.WaitGroup
	for _, w := range pool.workers[1:] {
		wg.Go(w.run)
	}
	pool.workers[0].run()
	wg.Wait()

	res.Counts = make([]uint64, nMax+1)
	var found []primeFind
	for _, w := range pool.workers {
		if w.err != nil {
			return nil, w.err
		}
		for period, n := range w.counts {
			res.Counts[period] += n
		}
		// a worker that split its work off discounted the nodes both it and
		// the taker walk, possibly below zero; the total comes out right
		res.Nodes += w.nodes
		found = append(found, w.found...)
	}
	res.Stopped = pool.stopped
	res.Splits = pool.splits
	res.Patterns, err = buildPrimePatterns(found, graph, dual)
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

// primeWorker holds the working state of one depth first search, and carries
// out the share of the search that its pool hands it (see search_work.go).
type primeWorker struct {
	_ cacheLinePad // the worker writes its fields all the time; see isolated

	graph     *primeGraph
	pool      *primePool
	maxLength []int // longest pattern rootable at each start state, or -1
	nMin      int
	nMax      int
	marking   bool
	countOnly bool
	dual      bool

	// set by WithPatternFunc: when non-nil, finished patterns are handed over
	// as they are found rather than recorded in `found`
	patternFunc func(*VanillaSiteswap) bool

	// the current work assignment: the start states still to search from, and
	// how much of the tree below startState belongs to it
	startState int
	endState   int
	rootPos    int  // levels below this take the one throw in `pattern` only
	loadLen    int  // length of the path in `pattern` to replay on the way down
	loading    bool // still replaying it

	// signal is how the pool reaches the worker in the middle of a search: it
	// is polled in the search loops and holds signalSplit and signalStop bits
	signal atomic.Uint32

	// guarded by pool.mu
	idle         bool
	splitPending bool

	// published for the pool to pick whom to split work off: the number of
	// start states the worker has left after the current one, and rootPos
	statesLeft atomic.Int64
	shownRoot  atomic.Int64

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
	counts []uint64
	nodes  uint64
	found  []primeFind

	// stopped unwinds the recursion: set when the pool stops the search, or
	// when building a pattern for patternFunc failed (the failure is kept in
	// err)
	stopped bool
	err     error

	_ cacheLinePad
}

// primeFind is a pattern as the search records it, before it is built.
type primeFind struct {
	heights []Height
	founder int // the start state it was found from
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
	col := 0
	if w.loading {
		col = w.loadColumn()
	}

	for ; col < len(om); col++ {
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

		if w.signal.Load() != 0 {
			w.answerSignal(col+1 < len(om))
			if w.stopped {
				break
			}
		}

		w.used[to]++
		w.pos++
		w.from = to
		w.genLoopsNormal()
		w.from = oldFrom
		w.pos--
		w.used[to]--

		// the rest of this level belongs to some other assignment
		if w.pos < w.rootPos {
			break
		}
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
	col := 0
	if w.loading {
		col = w.loadColumn()
	}

	for ; col < len(om); col++ {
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

			// as in jprime, only shift throws answer the pool, which keeps
			// the link branch free of the check
			if w.signal.Load() != 0 {
				w.answerSignal(col+1 < len(om))
				if w.stopped {
					break
				}
			}

			w.used[to]++
			w.pos++
			w.from = to
			w.genLoopsNormalMarking()
			w.from = oldFrom
			w.pos--
			w.used[to]--
		}

		if w.pos < w.rootPos {
			break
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
		w.found = append(w.found, primeFind{heights, w.startState})
		return
	}
	ss, err := buildPrimePattern(primeFind{heights, w.startState}, w.graph, w.dual)
	if err != nil {
		w.err = err
		w.stopped = true
		w.pool.stop()
		return
	}
	if !w.pool.emit(w.patternFunc, ss) {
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

// buildPrimePatterns turns the recorded throw sequences into validated
// siteswaps, in the order a single worker would have found them: by start
// state, and then by the throws, biggest first, because that is the order the
// columns of the graph are tried in. No pattern is a prefix of another found
// from the same start state, as it would have had to pass through it.
func buildPrimePatterns(found []primeFind, graph *primeGraph, dual bool) ([]*VanillaSiteswap, error) {
	slices.SortFunc(found, func(a, b primeFind) int {
		if c := cmp.Compare(a.founder, b.founder); c != 0 {
			return c
		}
		return slices.Compare(b.heights, a.heights)
	})
	res := make([]*VanillaSiteswap, 0, len(found))
	for _, f := range found {
		ss, err := buildPrimePattern(f, graph, dual)
		if err != nil {
			return nil, err
		}
		res = append(res, ss)
	}
	return res, nil
}

// buildPrimePattern turns one recorded throw sequence into a validated
// siteswap, mapping it out of the dual graph first when that is the one that
// was walked.
func buildPrimePattern(f primeFind, graph *primeGraph, dual bool) (*VanillaSiteswap, error) {
	heights := f.heights
	if dual {
		heights = dualHeights(heights, graph.height)
	}
	ss := Vanilla(heights...)
	if err := ss.Validate(); err != nil {
		return nil, fmt.Errorf("prime search: pattern %v from state %s is invalid: %w",
			Heights(heights), graph.stateString(f.founder), err)
	}
	return ss, nil
}
