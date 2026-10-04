package siteswap

// Splitting a prime search across goroutines, after the work stealing scheme
// of jprime's worker threads (src/common/WorkAssignment.cc, src/cpu/Worker.cc
// and src/cpu/CoordinatorCPU.cc).
//
// The search tree is cut up into work assignments. A worker that runs out of
// work goes to the pool, and if the pool has nothing to give it, the pool asks
// a busy worker to split its assignment and hand half over. A busy worker
// answers at the next point in its search where it can, so the trees, which
// are very uneven in size, end up shared however they are shaped.
//
// jprime's coordinator is a thread of its own that passes messages to and fro.
// Here the pool is a mutex and a condition variable that the workers call into
// when they need it, and the only thing a busy worker ever has to look at is a
// single atomic word, which it polls as it walks the tree.
//
// The patterns, counts and node count do not depend on how the work was split,
// how many workers took part, or in which order assignments ran; the tests
// hold the search to jprime's node counts with any number of workers.

import (
	"slices"
	"sync"
	"unsafe"
)

// primeWork is a work assignment: jprime's WorkAssignment, minus what it needs
// to be saved and resumed from a checkpoint.
//
// It covers the search from every start state in [startState, endState], but
// from startState only part of the tree: the part reached by following `path`
// down to level rootPos, and everything below the throws from there on that
// come after path[rootPos] in column order. When rootPos == len(path) that is
// every throw at level rootPos, so a fresh start state has rootPos 0 and no
// path.
type primeWork struct {
	startState int
	endState   int
	path       []Height
	rootPos    int
}

// Bits of primeWorker.signal.
const (
	signalSplit = 1 << iota // hand part of your work to the pool
	signalStop              // abandon the search
)

// primePool hands out work assignments to the workers, and arranges for busy
// workers to split their work when others are left idle.
type primePool struct {
	mu      sync.Mutex
	wake    sync.Cond // an assignment was queued, or the search is over
	workers []*primeWorker
	queue   []primeWork
	idle    int  // workers waiting in get
	pending int  // split requests not yet answered
	done    bool // no work is left anywhere, or the search was stopped
	stopped bool // the search was stopped before the walk was complete
	splits  int

	// emitMu serializes the calls to the pattern callback, and halted is
	// set, under it, once a call has declined
	emitMu sync.Mutex
	halted bool
}

func newPrimePool(work primeWork) *primePool {
	p := &primePool{queue: []primeWork{work}}
	p.wake.L = &p.mu
	return p
}

// get waits for an assignment for w, which has run out of work. It reports
// false when the search is over.
func (p *primePool) get(w *primeWorker) (primeWork, bool) {
	p.mu.Lock()
	defer p.mu.Unlock()

	// a request that w did not get round to answering lapses
	if w.splitPending {
		w.splitPending = false
		w.signal.And(^uint32(signalSplit))
		p.pending--
	}
	w.idle = true
	p.idle++

	for !p.done {
		if len(p.queue) > 0 {
			work := p.queue[0]
			p.queue = p.queue[1:]
			w.idle = false
			p.idle--
			p.requestSplits() // w can be split from now on
			return work, true
		}
		if p.idle == len(p.workers) {
			// nobody is left to split work off
			p.done = true
			p.wake.Broadcast()
			break
		}
		p.requestSplits()
		p.wake.Wait()
	}
	return primeWork{}, false
}

// give queues the part of its work that w split off at the pool's request.
func (p *primePool) give(w *primeWorker, work primeWork) {
	p.mu.Lock()
	defer p.mu.Unlock()

	w.splitPending = false
	w.signal.And(^uint32(signalSplit))
	p.pending--
	p.splits++
	p.queue = append(p.queue, work)
	p.requestSplits()
	p.wake.Signal()
}

// requestSplits asks busy workers to split their work, until there is a
// request out for every idle worker that the queue cannot serve. p.mu must be
// held.
func (p *primePool) requestSplits() {
	for p.pending < p.idle-len(p.queue) {
		w := p.splitTarget()
		if w == nil {
			return
		}
		w.splitPending = true
		w.signal.Or(signalSplit)
		p.pending++
	}
}

// splitTarget picks the busy worker to split work off, as jprime's
// find_stealing_target_mostremaining() does: the one with the most start
// states left over, failing that the one whose unexplored work starts highest
// up the tree, which is likely the most of it. p.mu must be held.
func (p *primePool) splitTarget() *primeWorker {
	var byStates, byRoot *primeWorker
	for _, w := range p.workers {
		if w.idle || w.splitPending {
			continue
		}
		if n := w.statesLeft.Load(); n > 0 && (byStates == nil || n > byStates.statesLeft.Load()) {
			byStates = w
		}
		if byRoot == nil || w.shownRoot.Load() < byRoot.shownRoot.Load() {
			byRoot = w
		}
	}
	if byStates != nil {
		return byStates
	}
	return byRoot
}

// stop ends the search for every worker.
func (p *primePool) stop() {
	p.mu.Lock()
	defer p.mu.Unlock()

	p.done = true
	p.stopped = true
	for _, w := range p.workers {
		w.signal.Or(signalStop)
	}
	p.wake.Broadcast()
}

// emit hands a pattern to the callback installed with WithPatternFunc, one
// pattern at a time, and stops the search once the callback declines. It
// reports whether the search goes on.
func (p *primePool) emit(fn func(*VanillaSiteswap) bool, ss *VanillaSiteswap) bool {
	p.emitMu.Lock()
	defer p.emitMu.Unlock()

	if p.halted {
		return false
	}
	if !fn(ss) {
		p.halted = true
		p.stop()
		return false
	}
	return true
}

// run carries out assignments until the search is over.
func (w *primeWorker) run() {
	for {
		work, ok := w.pool.get(w)
		if !ok {
			return
		}
		w.do(work)
	}
}

// do carries out one assignment, which may shrink while it runs as parts of it
// are split off.
func (w *primeWorker) do(work primeWork) {
	w.startState = work.startState
	w.endState = work.endState
	w.rootPos = work.rootPos
	w.loadLen = copy(w.pattern, work.path)
	w.loading = w.loadLen > 0

	for ; w.startState <= w.endState && !w.stopped; w.startState++ {
		w.publish()
		maxLength := w.maxLength[w.startState]
		if maxLength != -1 {
			if maxLength < w.nMin {
				// the bound only falls as the start state rises, so neither
				// this assignment nor any later one has anything left
				break
			}
			w.maxPossible = maxLength
			w.initializeWorkingVariables()
			w.genLoops()
		}
		// later start states are searched in full
		w.rootPos = 0
		w.loadLen = 0
		w.loading = false
	}
}

// publish shows the pool how much work w has left, for it to choose whom to
// split work off.
func (w *primeWorker) publish() {
	w.statesLeft.Store(int64(w.endState - w.startState))
	w.shownRoot.Store(int64(w.rootPos))
}

// loadColumn returns the column to start from at the current level while an
// assignment's path is being replayed: the one the path takes, or the first
// once the path has run out.
func (w *primeWorker) loadColumn() int {
	if w.pos >= w.loadLen {
		w.loading = false
		return 0
	}
	return slices.Index(w.graph.outThrowVal[w.from], w.pattern[w.pos])
}

// answerSignal responds to the pool from inside the search, at a point where
// pattern[:pos+1] is the path being walked. spare says whether there are
// columns left at this level after the current one.
//
// A split request that cannot be answered here stays pending until a point
// where it can, or until w runs out of work.
func (w *primeWorker) answerSignal(spare bool) {
	sig := w.signal.Load()
	if sig&signalStop != 0 {
		w.stopped = true
		return
	}
	if sig&signalSplit != 0 && (w.endState > w.startState || (spare && w.pos >= w.rootPos)) {
		w.pool.give(w, w.split())
	}
}

// split divides w's assignment in two, keeps one part and returns the other.
//
// Start states not yet begun go first, the upper half of them. Failing that,
// w gives away every throw left untried at the highest level of the tree that
// has any (jprime's split_takeall), which is the most work it can part with in
// one piece; whatever lies below the throw it is following at that level, it
// keeps. answerSignal only calls it where there is such a level.
func (w *primeWorker) split() primeWork {
	if w.endState > w.startState {
		take := (w.endState - w.startState + 1) / 2
		work := primeWork{startState: w.endState - take + 1, endState: w.endState}
		w.endState -= take
		w.publish()
		return work
	}

	from := w.startState
	for level := 0; level <= w.pos; level++ {
		ov := w.graph.outThrowVal[from]
		col := slices.Index(ov, w.pattern[level])
		if level >= w.rootPos && col+1 < len(ov) {
			path := append(slices.Clone(w.pattern[:level]), ov[col+1])
			w.rootPos = level + 1
			// both w and the taker complete the search tree nodes along the
			// path, so only the taker counts them
			w.nodes -= uint64(len(path))
			w.publish()
			return primeWork{startState: w.startState, endState: w.startState, path: path, rootPos: level}
		}
		from = w.graph.outMatrix[from][col]
	}
	panic("prime search: split called without any work to spare")
}

// cacheLineSize is the size of a cache line, or of the pair of them that some
// CPUs fetch together, on the machines the search is likely to run on.
const cacheLineSize = 128

type cacheLinePad [cacheLineSize]byte

// isolated allocates a slice that shares no cache line with any other
// allocation. The workers write their working arrays at every step of the
// search, and small arrays allocated one after the other end up side by side;
// were two workers' arrays to share a line, every write by one would evict it
// from the other's cache, and the search would run at the speed of that
// traffic instead.
func isolated[T any](n int) []T {
	var zero T
	pad := (cacheLineSize + int(unsafe.Sizeof(zero)) - 1) / max(int(unsafe.Sizeof(zero)), 1)
	return make([]T, n+2*pad)[pad : pad+n : pad+n]
}
