package siteswap

import "math/bits"

// RandomVanilla draws a pattern in O(period). It returns false for invalid
// parameters or an infeasible draw. With valid inputs, retry to sample a
// different landing permutation. intn must return a value in [0, n).
//
// As in generateLift, start with (P[i]-i) mod period and distribute extra
// props by adding whole periods to throws. Every pattern is reachable, but
// permutations admit different numbers of lifts, so the draw is nonuniform.
// Return the canonical rotation without reducing the requested period.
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

// VanillaPeriodWeights estimates pattern counts by period (index 0 unused).
// Return nil when heights preclude counting, so callers can sample periods
// uniformly.
//
// Each closed walk of length p contributes to trace(A^p). Divide by p for
// rotations, accepting fractional weights for repeats of shorter patterns.
// On large graphs approximate the distribution using only walks from the
// ground state.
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
