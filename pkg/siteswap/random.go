package siteswap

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
