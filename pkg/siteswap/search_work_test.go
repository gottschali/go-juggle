package siteswap

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// These test the pool and the splitting of work on their own, with workers
// that never search. That the search as a whole finds the same patterns and
// counts however it is split is held by search_test.go.

// poolWith is a pool of n workers, with work queued for the first to get.
func poolWith(n int, work primeWork) (*primePool, []*primeWorker) {
	pool := newPrimePool(work)
	workers := make([]*primeWorker, n)
	for i := range workers {
		workers[i] = &primeWorker{pool: pool}
	}
	pool.workers = workers
	return pool, workers
}

// within fails the test unless f returns before the timeout, so a pool that
// forgot to wake a worker fails the test instead of hanging it.
func within(t *testing.T, f func()) {
	t.Helper()
	done := make(chan struct{})
	go func() { f(); close(done) }()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("timed out: a worker was never woken")
	}
}

func TestPrimePoolHandsOutTheFirstAssignmentOnce(t *testing.T) {
	first := primeWork{startState: 0, endState: 9}
	pool, workers := poolWith(1, first)

	got, ok := pool.get(workers[0])
	require.True(t, ok)
	assert.Equal(t, first, got)
	assert.False(t, workers[0].idle, "a worker with work is not idle")

	// The only worker is back for more and nobody is left to split work
	// off: the search is over.
	_, ok = pool.get(workers[0])
	assert.False(t, ok)
	assert.True(t, pool.done)
	assert.False(t, pool.stopped, "it ran to the end, it was not stopped")
}

func TestPrimePoolAsksABusyWorkerToSplit(t *testing.T) {
	pool, workers := poolWith(2, primeWork{startState: 0, endState: 9})
	busy, idle := workers[0], workers[1]
	_, ok := pool.get(busy)
	require.True(t, ok)

	got := make(chan primeWork)
	go func() {
		work, ok := pool.get(idle)
		if ok {
			got <- work
		}
	}()

	// The idle worker waits, and the pool asks the busy one for work.
	require.Eventually(t, func() bool { return busy.signal.Load()&signalSplit != 0 }, 5*time.Second, time.Millisecond)

	handed := primeWork{startState: 5, endState: 9}
	pool.give(busy, handed)
	assert.Zero(t, busy.signal.Load()&signalSplit, "the request is answered")
	assert.False(t, busy.splitPending)
	select {
	case work := <-got:
		assert.Equal(t, handed, work)
	case <-time.After(5 * time.Second):
		t.Fatal("the idle worker never got the split-off work")
	}
	assert.Equal(t, 1, pool.splits)
}

func TestPrimePoolEndsWhenEveryoneRunsOut(t *testing.T) {
	pool, workers := poolWith(2, primeWork{endState: 3})
	_, ok := pool.get(workers[0])
	require.True(t, ok)

	finished := make(chan bool)
	go func() { _, ok := pool.get(workers[1]); finished <- ok }()
	require.Eventually(t, func() bool { return workers[0].signal.Load()&signalSplit != 0 }, 5*time.Second, time.Millisecond)

	// The busy worker has nothing to spare and runs dry as well: both are
	// idle with an empty queue, and the search is over for the one waiting.
	_, ok = pool.get(workers[0])
	assert.False(t, ok)
	select {
	case ok := <-finished:
		assert.False(t, ok)
	case <-time.After(5 * time.Second):
		t.Fatal("the waiting worker was never told the search is over")
	}
	assert.Zero(t, workers[0].signal.Load()&signalSplit, "a request the worker never answered lapses")
	assert.Zero(t, pool.pending)
}

func TestPrimePoolStop(t *testing.T) {
	pool, workers := poolWith(3, primeWork{endState: 3})
	pool.stop()

	for i, w := range workers {
		assert.NotZero(t, w.signal.Load()&signalStop, "worker %d is told to stop", i)
	}
	assert.True(t, pool.stopped)
	within(t, func() {
		_, ok := pool.get(workers[0])
		assert.False(t, ok, "no more work once stopped, whatever is queued")
	})
}

func TestPrimePoolEmitStopsOnceTheCallbackDeclines(t *testing.T) {
	pool, workers := poolWith(2, primeWork{})
	var seen int
	fn := func(*VanillaSiteswap) bool { seen++; return seen < 2 }

	assert.True(t, pool.emit(fn, nil), "the first is taken and the search goes on")
	assert.False(t, pool.emit(fn, nil), "the second is declined")
	assert.True(t, pool.stopped)
	assert.NotZero(t, workers[1].signal.Load()&signalStop)

	// Workers still on their way with patterns are not heard.
	assert.False(t, pool.emit(fn, nil))
	assert.Equal(t, 2, seen, "the callback is not called again after it declined")
}

func TestPrimePoolSplitTarget(t *testing.T) {
	pool, workers := poolWith(4, primeWork{})
	a, b, c, d := workers[0], workers[1], workers[2], workers[3]
	a.statesLeft.Store(3)
	b.statesLeft.Store(8)
	c.statesLeft.Store(5)
	d.statesLeft.Store(20)
	d.idle = true // nothing to split
	assert.Same(t, b, pool.splitTarget(), "the busy worker with the most start states left")

	b.splitPending = true // already asked
	assert.Same(t, c, pool.splitTarget())

	// With no start states left to give, the one whose unexplored work
	// starts highest up the tree.
	for _, w := range []*primeWorker{a, c} {
		w.statesLeft.Store(0)
	}
	a.shownRoot.Store(4)
	c.shownRoot.Store(2)
	assert.Same(t, c, pool.splitTarget())

	a.idle, c.idle = true, true
	assert.Nil(t, pool.splitTarget(), "nobody is busy")
}

func TestPrimeWorkerSplitsOffTheUpperStartStates(t *testing.T) {
	_, workers := poolWith(1, primeWork{})
	w := workers[0]
	w.startState, w.endState = 2, 9

	got := w.split()
	assert.Equal(t, primeWork{startState: 6, endState: 9}, got, "the upper half of what is not yet begun")
	assert.Equal(t, 5, w.endState, "and the worker keeps the rest")
	assert.EqualValues(t, 3, w.statesLeft.Load(), "which it shows the pool")

	w.startState, w.endState = 5, 6
	assert.Equal(t, primeWork{startState: 6, endState: 6}, w.split())
	assert.Equal(t, 5, w.endState)
}

func TestPrimeWorkerAnswerSignal(t *testing.T) {
	pool, workers := poolWith(2, primeWork{})
	w := workers[0]

	w.answerSignal(true)
	assert.False(t, w.stopped, "no signal, nothing to answer")

	w.signal.Or(signalStop)
	w.answerSignal(true)
	assert.True(t, w.stopped)

	w = workers[1]
	w.startState, w.endState = 0, 7
	w.splitPending = true
	pool.pending = 1
	w.signal.Or(signalSplit)
	w.answerSignal(false)
	assert.Equal(t, 1, pool.splits, "start states left to give are given wherever the worker is")
	assert.False(t, w.splitPending)
	require.NotEmpty(t, pool.queue)
	assert.Equal(t, primeWork{startState: 4, endState: 7}, pool.queue[len(pool.queue)-1])

	// With one start state left and no spare column at this level, the
	// request stays pending for a later point in the search.
	w.startState, w.endState = 3, 3
	w.signal.Or(signalSplit)
	w.splitPending = true
	pool.pending = 1
	w.answerSignal(false)
	assert.NotZero(t, w.signal.Load()&signalSplit)
	assert.Equal(t, 1, pool.splits)
}

func TestIsolatedHasTheLengthAsked(t *testing.T) {
	for _, n := range []int{0, 1, 7, 100} {
		ints := isolated[int](n)
		assert.Len(t, ints, n)
		assert.Equal(t, n, cap(ints), "no room to grow into a neighbour's cache line")
		for i := range ints {
			assert.Zero(t, ints[i])
			ints[i] = i + 1 // writable, and apart from any other
		}
	}
	type wide [5]int64
	assert.Len(t, isolated[wide](3), 3)
	assert.Len(t, isolated[bool](5), 5)
	assert.Len(t, isolated[struct{}](4), 4, "a type of size zero too")
}
