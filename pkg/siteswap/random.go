package siteswap

import "math/bits"

// RandomVanilla builds one random vanilla siteswap of the given period and
// props in O(period), without searching for it. It reports false when this
// draw does not fit (callers draw again): a pattern needs a landing
// permutation that carries few enough props, and room under maxHeight for
// the rest.
//
// The pattern is made the way generateLift does: a landing permutation P of
// the beats gives the base throws r[i] = (P[i]-i) mod period, which carry c
// props between them, and adding a multiple of the period to a throw
// carries one more. So choosing P at random, and then spreading the
// remaining props-c over the throws, reaches every vanilla siteswap.
//
// The draw is random but not uniform over patterns: periods, permutations
// and lifts are each drawn evenly, which weights patterns by how many ways
// they arise. intn returns a number in [0, n).
//
// The result is in canonical rotation, and is not reduced: 3 3 3 stays at
// period 3 when asked for it.
func RandomVanilla(props, period int, maxHeight Height, intn func(n int) int) (*VanillaSiteswap, bool) {
	if props < 1 || period < 1 || maxHeight < Height(props) {
		return nil, false
	}
	// Fisher-Yates
	perm := make([]int, period)
	for i := range perm {
		perm[i] = i
	}
	for i := period - 1; i > 0; i-- {
		j := intn(i + 1)
		perm[i], perm[j] = perm[j], perm[i]
	}

	heights := make([]Height, period)
	carried := 0
	for i, p := range perm {
		r := (p - i + period) % period
		heights[i] = Height(r)
		carried += r
	}
	carried /= period // exact: the base throws of a permutation sum to a multiple of period

	// room[i] is how many periods throw i can still be raised by.
	extra := props - carried
	if extra < 0 {
		return nil, false
	}
	open := make([]int, 0, period)
	room := make([]int, period)
	total := 0
	for i, h := range heights {
		if h > maxHeight {
			return nil, false
		}
		room[i] = int(maxHeight-h) / period
		if room[i] > 0 {
			open = append(open, i)
		}
		total += room[i]
	}
	if extra > total {
		return nil, false
	}
	for ; extra > 0; extra-- {
		k := intn(len(open))
		i := open[k]
		heights[i] += Height(period)
		room[i]--
		if room[i] == 0 {
			open[k] = open[len(open)-1]
			open = open[:len(open)-1]
		}
	}
	return Vanilla(heights...).normalizeRotation(), true
}

// maxWeightStates is the largest state graph VanillaPeriodWeights counts
// exactly. Counting costs about states² · maxPeriod, so past this it settles
// for the walks from the ground state alone.
const maxWeightStates = 600

// VanillaPeriodWeights says how many vanilla siteswaps of each period there
// are, so that a random period can be drawn in proportion to them: drawing it
// evenly would pick the lone pattern of period 1 as often as the thousands of
// period 7. The result is indexed by period (index 0 is unused), and it is
// nil when the heights are too large to count (the caller then draws evenly).
//
// A pattern of period p is a closed walk of p throws in the state graph, once
// for each of its p rotations, so the number of patterns is the number of
// closed walks over all states, trace(A^p), divided by p. (A pattern that
// repeats a shorter one counts for a fraction, which is negligible.) For a
// graph too big to do that, the walks from the ground state alone are
// counted: cheaper, and close enough at the longer periods, where nearly all
// the patterns are.
func VanillaPeriodWeights(props int, maxHeight Height, maxPeriod int) []float64 {
	h := int(maxHeight)
	if props < 1 || h < props || h > 62 || maxPeriod < 1 {
		return nil
	}
	ground := uint64(1)<<props - 1
	next := func(s uint64) []uint64 {
		if s&1 == 0 {
			return []uint64{s >> 1}
		}
		n := s >> 1
		out := make([]uint64, 0, h)
		for k := range h {
			if n&(1<<k) == 0 {
				out = append(out, n|1<<k)
			}
		}
		return out
	}
	// walks[p] is the closed walks of p throws from the given starts.
	count := func(starts []uint64) []float64 {
		walks := make([]float64, maxPeriod+1)
		for _, start := range starts {
			vec := map[uint64]float64{start: 1}
			for p := 1; p <= maxPeriod; p++ {
				nv := make(map[uint64]float64, len(vec))
				for s, c := range vec {
					for _, n := range next(s) {
						nv[n] += c
					}
				}
				vec = nv
				walks[p] += vec[start]
			}
		}
		return walks
	}

	states := binomial(h, props)
	var walks []float64
	if states <= maxWeightStates {
		all := make([]uint64, 0, states)
		for s := uint64(0); s < 1<<h; s++ {
			if bits.OnesCount64(s) == props {
				all = append(all, s)
			}
		}
		walks = count(all)
		for p := 1; p <= maxPeriod; p++ {
			walks[p] /= float64(p)
		}
	} else {
		walks = count([]uint64{ground})
	}
	return walks
}

// binomial is n choose k, capped at a value far above maxWeightStates: the
// caller only compares it with that, and the cap keeps the product below
// 2^31, so it cannot overflow the 32-bit int of the wasm build.
func binomial(n, k int) int {
	const limit = 1 << 20
	r := 1
	for i := 1; i <= k; i++ {
		r = r * (n - k + i) / i
		if r > limit {
			return limit
		}
	}
	return r
}
